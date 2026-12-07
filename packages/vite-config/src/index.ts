import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { PluginOption, UserConfig } from 'vite'

export const browserTarget = ['es2019', 'safari13', 'chrome80', 'firefox78']

export interface PackageJson {
  name: string
  version: string
  license?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  noah?: {
    plugin?: { id: string; name: string; bundle: string; description?: string; hook?: string }
  }
}

export function readPackage(dir = process.cwd()): PackageJson {
  return JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
}

function externals(pkg: PackageJson) {
  const names = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })
  return (id: string) => names.some((name) => id === name || id.startsWith(`${name}/`))
}

interface CommonOptions {
  define?: Record<string, unknown>
  plugins?: PluginOption[]
}

function defines(pkg: PackageJson, extra: Record<string, unknown> = {}) {
  const entries = Object.entries({ __NOAH_VERSION__: pkg.version, ...extra })
  return Object.fromEntries(entries.map(([key, value]) => [key, JSON.stringify(value)]))
}

export function library(
  options: CommonOptions & { entry: string | Record<string, string> },
): UserConfig {
  const pkg = readPackage()
  return {
    plugins: options.plugins,
    define: defines(pkg, options.define),
    build: {
      target: browserTarget,
      outDir: 'dist',
      sourcemap: true,
      minify: false,
      lib: {
        entry: options.entry,
        formats: ['es'],
        fileName: (_format, name) => `${name}.js`,
      },
      rolldownOptions: {
        external: externals(pkg),
      },
    },
  }
}

/**
 * What `noah-ui.js` exposes on `window.__NOAH_SHARED__` for lazy plugin bundles: each
 * module's global and the names it carries. Only these names are kept, so the devtools
 * window pays for what plugins actually use rather than all of Solid.
 */
export const sharedRuntime: Record<string, { global: string; names: string[] }> = {
  'solid-js': {
    global: '__NOAH_SHARED__.solid',
    names: [
      'For',
      'Index',
      'Match',
      'Show',
      'Switch',
      'batch',
      'createComponent',
      'createContext',
      'createEffect',
      'createMemo',
      'createRoot',
      'createSignal',
      'on',
      'onCleanup',
      'onMount',
      'splitProps',
      'untrack',
      'useContext',
    ],
  },
  'solid-js/web': {
    global: '__NOAH_SHARED__.solidWeb',
    names: [
      'addEventListener',
      'className',
      'createComponent',
      'effect',
      'insert',
      'memo',
      'mergeProps',
      'render',
      'setAttribute',
      'setStyleProperty',
      'spread',
      'style',
      'template',
      'use',
    ],
  },
  'solid-js/store': {
    global: '__NOAH_SHARED__.solidStore',
    names: ['createStore', 'produce', 'reconcile', 'unwrap'],
  },
}

const SHARED_MODULE = 'virtual:noah-shared'
const RESOLVED = `\0${SHARED_MODULE}`

/**
 * Provides `virtual:noah-shared`, whose default export is the object `noah-ui.js` assigns
 * to `window.__NOAH_SHARED__`, built from {@link sharedRuntime}.
 */
export function sharedRuntimeProvider(): PluginOption {
  return {
    name: 'noah:shared-runtime',
    resolveId: (id) => (id === SHARED_MODULE ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined
      const modules = Object.entries(sharedRuntime)
      const imports = modules.map(
        ([name, { names }], index) =>
          `import { ${names.map((item) => `${item} as m${index}_${item}`).join(', ')} } from '${name}'`,
      )
      const entries = modules.map(([, { global, names }], index) => {
        const key = global.split('.').pop()
        return `${key}: { ${names.map((item) => `${item}: m${index}_${item}`).join(', ')} }`
      })
      return [...imports, `export default { ${entries.join(', ')} }`].join('\n')
    },
  }
}

// A plugin bundle that imports a name noah-ui.js does not share would get `undefined`.
function sharedImportCheck(): PluginOption {
  const pattern = /import\s*\{([^}]*)\}\s*from\s*["'](solid-js(?:\/web|\/store)?)["']/g
  return {
    name: 'noah:shared-imports',
    enforce: 'post',
    transform(code, id) {
      for (const [, list = '', module = ''] of code.matchAll(pattern)) {
        const allowed = sharedRuntime[module]!.names
        for (const part of list.split(',')) {
          const name = part
            .trim()
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)[0]
          if (name && !part.trim().startsWith('type ') && !allowed.includes(name)) {
            this.error(
              `${id} imports ${name} from ${module}, which noah-ui.js does not share. Add it to sharedRuntime in @noah/vite-config.`,
            )
          }
        }
      }
    },
  }
}

export function bundle(
  options: CommonOptions & {
    entry: string
    name?: string
    fileName: string
    shared?: Record<string, string> | boolean
  },
): UserConfig {
  const pkg = readPackage()
  const shared =
    options.shared === true
      ? Object.fromEntries(
          Object.entries(sharedRuntime).map(([name, { global }]) => [name, global]),
        )
      : options.shared || undefined
  return {
    plugins:
      options.shared === true ? [...(options.plugins ?? []), sharedImportCheck()] : options.plugins,
    define: {
      ...defines(pkg, options.define),
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      target: browserTarget,
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: true,
      minify: true,
      license: { fileName: `${options.fileName}.licenses.md` },
      lib: {
        entry: options.entry,
        name: options.name ?? '__noah_bundle__',
        formats: ['iife'],
        fileName: () => `${options.fileName}.js`,
      },
      rolldownOptions: shared && {
        external: Object.keys(shared),
        output: { globals: shared },
      },
    },
  }
}

const PNPM_SOURCE = /node_modules\/\.pnpm\/([^/]+)\/node_modules\/((?:@[^/]+\/)?[^/]+)\//

function listFiles(dir: string, suffix: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listFiles(path, suffix)
    return entry.name.endsWith(suffix) ? [path] : []
  })
}

function packageDir(name: string, from: string[]): string | undefined {
  for (const base of from) {
    const dir = join(base, 'node_modules', name)
    if (existsSync(join(dir, 'package.json'))) return realpathSync(dir)
  }
  return undefined
}

function licenseText(dir: string): string {
  const file = readdirSync(dir).find((name) => /^licen[cs]e/i.test(name))
  return file ? readFileSync(join(dir, file), 'utf8').trim() : ''
}

// Upstream builds that pre-bundle their dependencies only reveal them in their source maps.
function vendoredLicenses(name: string): string {
  const upstream = packageDir(name, [process.cwd()])
  if (!upstream) return ''

  const found = new Map<string, { version: string; store: string }>()
  for (const map of listFiles(upstream, '.js.map')) {
    const { sources = [] } = JSON.parse(readFileSync(map, 'utf8')) as { sources?: string[] }
    for (const source of sources) {
      const match = PNPM_SOURCE.exec(source.replace(/\\/g, '/'))
      const version = match && /^(?:@[^+]+\+)?[^@]+@([^_]+)/.exec(match[1]!)?.[1]
      if (version && match[2] !== name) found.set(match[2]!, { version, store: match[1]! })
    }
  }

  // Prefer the exact version from the local pnpm store, then whatever the upstream resolves.
  const pnpmRoot = upstream.replace(/\\/g, '/').split('/.pnpm/')[0] + '/.pnpm'
  const stores = existsSync(pnpmRoot) ? readdirSync(pnpmRoot) : []
  const near = join(upstream, name.startsWith('@') ? '../../..' : '../..')
  const sections = [...found]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dep, { version, store }]) => {
      const prefix = `${dep.replace('/', '+')}@`
      const candidates = [
        store,
        ...stores.filter((entry) => entry.startsWith(prefix + version)),
        ...stores.filter((entry) => entry.startsWith(prefix)),
      ]
      const dir = packageDir(dep, [...candidates.map((entry) => join(pnpmRoot, entry)), near, '.'])
      const license = dir ? readPackage(dir).license : undefined
      const text = dir ? licenseText(dir) : ''
      return `### ${dep} - ${version}${license ? ` (${license})` : ''}\n\n${text}`.trim()
    })

  return sections.length ? `\n## Bundled inside ${name}\n\n${sections.join('\n\n')}\n` : ''
}

/**
 * Adds the licenses of a frame bundle that is inlined as text, and of the packages an upstream
 * build bundled into its own files, to `dist/<fileName>.licenses.md`.
 */
export function frameLicenses(options: {
  frameDir: string
  fileName: string
  vendored?: string[]
}): PluginOption {
  return {
    name: 'noah:frame-licenses',
    apply: 'build',
    closeBundle() {
      const frameFile = join(options.frameDir, 'frame.licenses.md')
      const parts = [
        existsSync(frameFile) ? readFileSync(frameFile, 'utf8') : '',
        ...(options.vendored ?? []).map(vendoredLicenses),
      ]
      appendFileSync(join('dist', `${options.fileName}.licenses.md`), `\n${parts.join('\n')}`)
    },
  }
}
