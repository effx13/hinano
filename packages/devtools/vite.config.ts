import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { bundle, library, readPackage, sharedRuntimeProvider } from '@noah/vite-config'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

const workspaceDirs = (deps: Record<string, string> = {}) =>
  Object.entries(deps)
    .filter(([, range]) => range.startsWith('workspace:'))
    .map(([name]) => resolve('node_modules', name))

const lazyPackages = workspaceDirs(readPackage().devDependencies)

const MAP_URL = /\/\/# sourceMappingURL=(\S+)\s*$/

// A script as published under dist/plugins/<name>, pointing at its map under the new name.
const publishAs = (file: string, name: string) => {
  const code = readFileSync(file, 'utf8')
  const map = MAP_URL.exec(code)?.[1]
  return {
    name,
    code: map ? code.replace(MAP_URL, `//# sourceMappingURL=${basename(name)}.map`) : code,
    map: map && resolve(file, '..', map),
  }
}

const sri = (code: string) => `sha384-${createHash('sha384').update(code).digest('base64')}`

// Built-in plugins whose panel is a separate file, loaded the first time its tab opens.
const lazyPanels = workspaceDirs(readPackage().dependencies).flatMap((dir) => {
  const file = resolve(dir, 'dist/lazy.bundle.js')
  if (!existsSync(file)) return []
  const id = readPackage(dir).name.replace('@noah/plugin-', '')
  const output = publishAs(file, `${id}.panel.js`)
  return [
    { id, index: realpathSync(resolve(dir, 'dist/index.js')), output, integrity: sri(output.code) },
  ]
})

const LAZY_IMPORT = 'import("./lazy.js")'

const splitPanels: Plugin = {
  name: 'noah:lazy-panels',
  transform(code, id) {
    const path = id.split('?')[0]!
    if (!path.endsWith('index.js') || !existsSync(path)) return undefined
    const panel = lazyPanels.find((item) => item.index === realpathSync(path))
    if (!panel) return undefined
    if (!code.includes(LAZY_IMPORT)) this.error(`${id} does not contain ${LAZY_IMPORT}`)
    return {
      code: code.replaceAll(LAZY_IMPORT, `__NOAH_SHARED__.loadPanel(${JSON.stringify(panel.id)})`),
      map: null,
    }
  },
}

// Bundled-but-lazy plugins, with an SRI hash so the loader can verify what it fetches.
const lazyPlugins = lazyPackages.flatMap((dir) => {
  const plugin = readPackage(dir).noah?.plugin
  if (!plugin) return []

  const output = publishAs(resolve(dir, plugin.bundle), `${plugin.id}.js`)
  return [{ ...plugin, output, integrity: sri(output.code) }]
})

const copyLazyPlugins: Plugin = {
  name: 'noah:lazy-plugins',
  apply: 'build',
  closeBundle() {
    mkdirSync('dist/plugins', { recursive: true })
    for (const { output } of [...lazyPlugins, ...lazyPanels]) {
      writeFileSync(`dist/plugins/${output.name}`, output.code)
      if (output.map) cpSync(output.map, `dist/plugins/${output.name}.map`)
    }
  },
}

const manifests = lazyPlugins.map(({ id, name, description, hook, integrity }) => ({
  id,
  name,
  description,
  hook,
  integrity,
}))

// Modules noah.js already contains; noah-ui.js reads them from the global noah.js sets.
const shared: Record<string, string> = {
  '@noah/agent': '__NOAH_SHARED__.agent',
  '@noah/protocol': '__NOAH_SHARED__.protocol',
  '@noah/plugin-network/agent': '__NOAH_SHARED__.network',
  '@noah/hooks': '__NOAH_SHARED__.hooks',
}

export default defineConfig(({ mode }) => {
  if (mode === 'ui') {
    return bundle({
      entry: 'src/ui.ts',
      fileName: 'noah-ui',
      plugins: [copyLazyPlugins, splitPanels, sharedRuntimeProvider()],
      define: {
        __NOAH_BUILTIN_PLUGINS__: manifests,
        __NOAH_PANEL_INTEGRITY__: Object.fromEntries(
          lazyPanels.map((panel) => [panel.id, panel.integrity]),
        ),
      },
      shared,
    })
  }

  if (mode === 'bundle') {
    return bundle({
      entry: 'src/global.ts',
      name: 'Noah',
      fileName: 'noah',
      define: { __NOAH_UI_INTEGRITY__: sri(readFileSync('dist/noah-ui.js', 'utf8')) },
    })
  }

  return library({
    entry: 'src/index.ts',
    define: {
      __NOAH_BUILTIN_PLUGINS__: [],
      __NOAH_UI_INTEGRITY__: '',
      __NOAH_PANEL_INTEGRITY__: {},
    },
  })
})
