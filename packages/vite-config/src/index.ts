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

export function bundle(
  options: CommonOptions & { entry: string; name?: string; fileName: string },
): UserConfig {
  const pkg = readPackage()
  return {
    plugins: options.plugins,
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
