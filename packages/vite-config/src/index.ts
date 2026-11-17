import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { PluginOption, UserConfig } from 'vite'

export const browserTarget = ['es2019', 'safari13', 'chrome80', 'firefox78']

export interface PackageJson {
  name: string
  version: string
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
