import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin, PluginOption, UserConfig } from 'vite'

export const browserTarget = ['es2019', 'safari13', 'chrome80', 'firefox78']

export interface PackageJson {
  name: string
  version: string
  license?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  exports?: Record<string, string | { types: string; default: string }>
  hinano?: {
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

/** Private packages that are published as part of `@hinano/plugin-kit`, and the names they go by there. */
export const publicNames: Record<string, string> = {
  '@hinano/agent': '@hinano/plugin-kit/agent',
  '@hinano/protocol': '@hinano/plugin-kit/protocol',
}

/**
 * Finds the workspace packages a published package contains: every subpath export whose name is
 * a private package in its devDependencies. `./swr` of `@hinano/devtools` is `@hinano/plugin-swr`,
 * `./hooks` is `@hinano/hooks` and `./hooks/auto` is `@hinano/hooks/auto`.
 *
 * @param dir - Directory of the published package.
 * @returns For each output path in `dist`, without extension, the package it is built from, the
 * package's directory, and its JavaScript and type entries.
 */
export function bundledEntries(dir = process.cwd()) {
  const { exports = {}, devDependencies = {} } = readPackage(dir)
  return Object.entries(exports).flatMap(([subpath, target]) => {
    if (subpath === '.' || typeof target === 'string') return []
    const path = subpath.slice(2)
    const [id = '', ...rest] = path.split('/')
    const name = [`@hinano/plugin-${id}`, `@hinano/${id}`].find((item) => item in devDependencies)
    if (!name) throw new Error(`${subpath} is in exports but no devDependency provides it`)
    const source = realpathSync(resolve(dir, 'node_modules', name))
    const entry = readPackage(source).exports?.[['.', ...rest].join('/')]
    if (!entry || typeof entry === 'string') throw new Error(`${name} does not export ${subpath}`)
    return [
      {
        path,
        name,
        dir: source,
        js: resolve(source, entry.default),
        types: resolve(source, entry.types),
      },
    ]
  })
}

/** Makes a published package import `@hinano/plugin-kit/agent` where the sources name `@hinano/agent`. */
export function usePublicNames(): Plugin {
  return {
    name: 'hinano:public-names',
    enforce: 'pre',
    resolveId: (id) => (id in publicNames ? { id: publicNames[id]!, external: true } : undefined),
  }
}

// The reverse for self-contained bundles, so that they hold one copy of each module.
function usePrivateNames(): Plugin {
  return {
    name: 'hinano:private-names',
    enforce: 'pre',
    resolveId(id, importer) {
      const name = Object.keys(publicNames).find((key) => publicNames[key] === id)
      return name && this.resolve(name, importer)
    },
  }
}

interface CommonOptions {
  define?: Record<string, unknown>
  plugins?: PluginOption[]
}

function defines(pkg: PackageJson, extra: Record<string, unknown> = {}) {
  const entries = Object.entries({ __HINANO_VERSION__: pkg.version, ...extra })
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
 * What `hinano-ui.js` exposes on `window.__HINANO_SHARED__` for lazy plugin and panel bundles:
 * each module's global and the names it carries. Solid keeps only the listed names, so the
 * devtools window pays for what plugins use rather than all of it. Modules without `names`
 * are shared whole. `@hinano/protocol`, `@hinano/agent` and `@hinano/hooks` come from `hinano.js`.
 */
export const sharedRuntime: Record<string, { global: string; names?: string[] }> = {
  'solid-js': {
    global: '__HINANO_SHARED__.solid',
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
      'createResource',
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
    global: '__HINANO_SHARED__.solidWeb',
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
    global: '__HINANO_SHARED__.solidStore',
    names: ['createStore', 'produce', 'reconcile', 'unwrap'],
  },
  '@hinano/plugin-kit': {
    global: '__HINANO_SHARED__.pluginKit',
    names: [
      'copyText',
      'createDisposables',
      'createFrame',
      'createState',
      'createStorage',
      'debounce',
      'definePlugin',
      'formatBytes',
      'formatDuration',
      'formatTime',
      'frameGlobals',
      'h',
      'injectStyle',
      'isSafeUrl',
      'lazy',
      'mountLazy',
      'onGlobalAssigned',
      'patchMethod',
      'registerPlugin',
      'trustedHtml',
      'waitFor',
    ],
  },
  '@hinano/protocol': { global: '__HINANO_SHARED__.protocol' },
  '@hinano/agent': { global: '__HINANO_SHARED__.agent' },
  '@hinano/hooks': { global: '__HINANO_SHARED__.hooks' },
  '@hinano/ui/icons': { global: '__HINANO_SHARED__.uiIcons' },
  '@hinano/ui/layout': { global: '__HINANO_SHARED__.uiLayout' },
  '@hinano/ui/toolbar': { global: '__HINANO_SHARED__.uiToolbar' },
  '@hinano/ui/split-view': { global: '__HINANO_SHARED__.uiSplitView' },
  '@hinano/ui/json-tree': { global: '__HINANO_SHARED__.uiJsonTree' },
  '@hinano/ui/remote-object': { global: '__HINANO_SHARED__.uiRemoteObject' },
}

const SHARED_MODULE = 'virtual:hinano-shared'
const RESOLVED = `\0${SHARED_MODULE}`

/**
 * Provides `virtual:hinano-shared`, whose default export is the object `hinano-ui.js` assigns
 * to `window.__HINANO_SHARED__`, built from {@link sharedRuntime}.
 */
export function sharedRuntimeProvider(): PluginOption {
  return {
    name: 'hinano:shared-runtime',
    resolveId: (id) => (id === SHARED_MODULE ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined
      const modules = Object.entries(sharedRuntime)
      const imports = modules.map(([name, { names }], index) =>
        names
          ? `import { ${names.map((item) => `${item} as m${index}_${item}`).join(', ')} } from '${name}'`
          : `import * as m${index} from '${name}'`,
      )
      const entries = modules.map(([, { global, names }], index) => {
        const key = global.split('.').pop()
        return names
          ? `${key}: { ${names.map((item) => `${item}: m${index}_${item}`).join(', ')} }`
          : `${key}: m${index}`
      })
      return [...imports, `export default { ${entries.join(', ')} }`].join('\n')
    },
  }
}

// A plugin bundle that imports a name hinano-ui.js does not share would get `undefined`.
function sharedImportCheck(): PluginOption {
  const curated = Object.keys(sharedRuntime).filter((name) => sharedRuntime[name]!.names)
  const escaped = curated.map((name) => name.replace(/[\\/.]/g, '\\$&')).join('|')
  const pattern = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*["'](${escaped})["']`, 'g')
  return {
    name: 'hinano:shared-imports',
    enforce: 'post',
    transform(code, id) {
      for (const [, list = '', module = ''] of code.matchAll(pattern)) {
        const allowed = sharedRuntime[module]!.names!
        for (const part of list.split(',')) {
          const name = part
            .trim()
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)[0]
          if (name && !part.trim().startsWith('type ') && !allowed.includes(name)) {
            this.error(
              `${id} imports ${name} from ${module}, which hinano-ui.js does not share. Add it to sharedRuntime in @hinano/vite-config.`,
            )
          }
        }
      }
    },
  }
}

const EXPORT_ALL_LOOP = /for \(var name in all\)(\s*\{)?\s*__defProp\(/

// Rolldown builds namespace objects with `for...in`, which also walks properties a page added
// to `Object.prototype` and then fails on them. Script-tag bundles run on any page.
function ownExportsOnly(): PluginOption {
  return {
    name: 'hinano:own-exports-only',
    renderChunk(code) {
      if (!code.includes('var __exportAll')) return null
      if (!EXPORT_ALL_LOOP.test(code)) {
        this.error('Rolldown changed __exportAll; update ownExportsOnly in @hinano/vite-config.')
      }
      return {
        code: code.replace(
          EXPORT_ALL_LOOP,
          (_, brace = '') =>
            `for (var name in all)${brace} if (Object.prototype.hasOwnProperty.call(all, name)) __defProp(`,
        ),
        map: null,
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
    plugins: [
      ...(options.plugins ?? []),
      usePrivateNames(),
      ownExportsOnly(),
      ...(options.shared === true ? [sharedImportCheck()] : []),
    ],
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
        name: options.name ?? '__hinano_bundle__',
        formats: ['iife'],
        fileName: () => `${options.fileName}.js`,
      },
      rolldownOptions: {
        external: shared && Object.keys(shared),
        // Ignore-listed in browser devtools, so console calls point at the page's own code.
        output: { globals: shared, sourcemapIgnoreList: () => true },
      },
    },
  }
}

/**
 * Builds a plugin's lazily loaded panel (`src/lazy.tsx`) as `dist/lazy.bundle.js`, an IIFE
 * that sets `window.__HINANO_PANELS__[id]` and reads its runtime from `hinano-ui.js`. The
 * devtools build copies it next to the lazy plugins and points the plugin's
 * `import('./lazy')` at it.
 */
export function panelBundle(options: CommonOptions & { id: string; entry?: string }): UserConfig {
  return bundle({
    ...options,
    entry: options.entry ?? 'src/lazy.tsx',
    name: `__HINANO_PANELS__.${options.id}`,
    fileName: 'lazy.bundle',
    shared: true,
  })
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
    name: 'hinano:frame-licenses',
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
