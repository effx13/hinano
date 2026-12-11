import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import {
  bundle,
  bundledEntries,
  library,
  readPackage,
  sharedRuntimeProvider,
  usePublicNames,
} from '@hinano/vite-config'
import type { Plugin, UserConfig } from 'vite'
import { defineConfig } from 'vite'

const panelPackages = Object.keys(readPackage().devDependencies ?? {})
  .filter((name) => name.startsWith('@hinano/plugin-'))
  .map((name) => resolve('node_modules', name))

const MAP_URL = /\/\/# sourceMappingURL=(\S+)\s*$/

// A script as published under dist/plugins/<name>, pointing at its map under the new name.
const publishAs = (file: string, name: string) => {
  const code = readFileSync(file, 'utf8')
  const map = MAP_URL.exec(code)?.[1]
  return {
    name,
    code: map ? code.replace(MAP_URL, `//# sourceMappingURL=${basename(name)}.map`) : code,
    map: map && resolve(file, '..', map),
    licenses: readFileSync(file.replace(/js$/, 'licenses.md'), 'utf8'),
  }
}

const sri = (code: string) => `sha384-${createHash('sha384').update(code).digest('base64')}`

// Built-in plugins whose panel is a separate file, loaded the first time its tab opens.
const lazyPanels = panelPackages.flatMap((dir) => {
  const file = resolve(dir, 'dist/lazy.bundle.js')
  if (readPackage(dir).hinano?.plugin || !existsSync(file)) return []
  const id = readPackage(dir).name.replace('@hinano/plugin-', '')
  const output = publishAs(file, `${id}.panel.js`)
  return [
    { id, index: realpathSync(resolve(dir, 'dist/index.js')), output, integrity: sri(output.code) },
  ]
})

const LAZY_IMPORT = 'import("./lazy.js")'

const splitPanels: Plugin = {
  name: 'hinano:lazy-panels',
  transform(code, id) {
    const path = id.split('?')[0]!
    if (!path.endsWith('index.js') || !existsSync(path)) return undefined
    const panel = lazyPanels.find((item) => item.index === realpathSync(path))
    if (!panel) return undefined
    if (!code.includes(LAZY_IMPORT)) this.error(`${id} does not contain ${LAZY_IMPORT}`)
    return {
      code: code.replaceAll(
        LAZY_IMPORT,
        `__HINANO_SHARED__.loadPanel(${JSON.stringify(panel.id)})`,
      ),
      map: null,
    }
  },
}

const SOLID_TEMPLATE = 't.innerHTML = html'

// Solid clones its templates from innerHTML, which throws on pages that enforce Trusted Types.
const trustedTemplates: Plugin = {
  name: 'hinano:trusted-templates',
  transform(code, id) {
    if (!/solid-js[/\\]web[/\\]dist[/\\]/.test(id.split('?')[0]!)) return undefined
    if (!code.includes(SOLID_TEMPLATE)) this.error(`${id} does not contain "${SOLID_TEMPLATE}"`)
    const patched = code.replace(SOLID_TEMPLATE, 't.innerHTML = __hinanoTrustedHtml(html)')
    return {
      code: `import { trustedHtml as __hinanoTrustedHtml } from '@hinano/plugin-kit'\n${patched}`,
      map: null,
    }
  },
}

// Settings › Integrations lists the optional plugins in this order.
const PLUGIN_GROUPS: Record<string, string[]> = {
  'Developer tools': [
    'rendering',
    'sensors',
    'request-conditions',
    'search',
    'changes',
    'animations',
    'css-overview',
    'accessibility',
    'performance-monitor',
    'prefetch',
    'recorder',
    'media',
    'webaudio',
  ],
  Frameworks: ['react', 'vue', 'angular', 'svelte', 'solid', 'preact'],
  Libraries: [
    'tanstack-query',
    'swr',
    'graphql',
    'redux',
    'tanstack-router',
    'tanstack-form',
    'react-hook-form',
    'three',
  ],
}

const pluginOrder = Object.entries(PLUGIN_GROUPS).flatMap(([group, ids]) =>
  ids.map((id, index) => ({ id, group: index ? undefined : group })),
)

// Bundled-but-lazy plugins, with an SRI hash so the loader can verify what it fetches.
const lazyPlugins = panelPackages.flatMap((dir) => {
  const plugin = readPackage(dir).hinano?.plugin
  if (!plugin) return []

  const output = publishAs(resolve(dir, plugin.bundle), `${plugin.id}.js`)
  return [{ ...plugin, output, integrity: sri(output.code) }]
})

const copyLazyPlugins: Plugin = {
  name: 'hinano:lazy-plugins',
  apply: 'build',
  closeBundle() {
    mkdirSync('dist/plugins', { recursive: true })
    for (const { output } of [...lazyPlugins, ...lazyPanels]) {
      writeFileSync(`dist/plugins/${output.name}`, output.code)
      if (output.map) cpSync(output.map, `dist/plugins/${output.name}.map`)
      if (/^## /m.test(output.licenses)) {
        writeFileSync(`dist/plugins/${output.name.replace(/js$/, 'licenses.md')}`, output.licenses)
      }
    }
  },
}

for (const { id } of lazyPlugins) {
  if (!pluginOrder.some((item) => item.id === id)) throw new Error(`${id} is in no PLUGIN_GROUPS`)
  if (!readPackage().exports?.[`./${id}`]) throw new Error(`exports has no "./${id}"`)
}

const manifests = pluginOrder.flatMap(({ id, group }) =>
  lazyPlugins
    .filter((plugin) => plugin.id === id)
    .map(({ name, description, hook, integrity }) => ({
      id,
      name,
      group,
      description,
      hook,
      integrity,
    })),
)

// Modules hinano.js already contains; hinano-ui.js reads them from the global hinano.js sets.
const shared: Record<string, string> = {
  '@hinano/agent': '__HINANO_SHARED__.agent',
  '@hinano/protocol': '__HINANO_SHARED__.protocol',
  '@hinano/plugin-network/agent': '__HINANO_SHARED__.network',
  '@hinano/hooks': '__HINANO_SHARED__.hooks',
}

const internalName = (name: string) =>
  name
    .replace(/^packages\/([^/]+)\/(?:dist|src)\//, 'internal/$1/')
    .replace(/^plugins\/([^/]+)\/(?:dist|src)\//, 'internal/plugin-$1/')

// The npm entries keep one file per module, so that apps bundle only the panels they import.
function npmEntries(): UserConfig {
  const entries = bundledEntries()
  const config = library({
    entry: {
      index: 'src/index.ts',
      ...Object.fromEntries(entries.map(({ path, js }) => [path, js])),
    },
    plugins: [usePublicNames()],
    define: {
      __HINANO_BUILTIN_PLUGINS__: [],
      __HINANO_UI_INTEGRITY__: '',
      __HINANO_PANEL_INTEGRITY__: {},
    },
  })
  return {
    ...config,
    build: {
      ...config.build,
      rolldownOptions: {
        ...config.build?.rolldownOptions,
        output: {
          preserveModules: true,
          preserveModulesRoot: '../..',
          entryFileNames: ({ name }) => `${internalName(name)}.js`,
        },
      },
    },
  }
}

export default defineConfig(({ mode }) => {
  if (mode === 'ui') {
    return bundle({
      entry: 'src/ui.ts',
      fileName: 'hinano-ui',
      plugins: [copyLazyPlugins, splitPanels, trustedTemplates, sharedRuntimeProvider()],
      define: {
        __HINANO_BUILTIN_PLUGINS__: manifests,
        __HINANO_PANEL_INTEGRITY__: Object.fromEntries(
          lazyPanels.map((panel) => [panel.id, panel.integrity]),
        ),
      },
      shared,
    })
  }

  if (mode === 'bundle') {
    return bundle({
      entry: 'src/global.ts',
      name: 'Hinano',
      fileName: 'hinano',
      define: { __HINANO_UI_INTEGRITY__: sri(readFileSync('dist/hinano-ui.js', 'utf8')) },
    })
  }

  return npmEntries()
})
