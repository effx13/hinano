import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { bundle, library, readPackage } from '@noah/vite-config'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

const lazyPackages = Object.entries(readPackage().devDependencies ?? {})
  .filter(([, range]) => range.startsWith('workspace:'))
  .map(([name]) => resolve('node_modules', name))

// Bundled-but-lazy plugins, with an SRI hash so the loader can verify what it fetches.
const lazyPlugins = lazyPackages.flatMap((dir) => {
  const plugin = readPackage(dir).noah?.plugin
  if (!plugin) return []

  const file = resolve(dir, plugin.bundle)
  const integrity = `sha384-${createHash('sha384').update(readFileSync(file)).digest('base64')}`

  return [{ ...plugin, file, integrity }]
})

const copyLazyPlugins: Plugin = {
  name: 'noah:lazy-plugins',
  apply: 'build',
  closeBundle() {
    mkdirSync('dist/plugins', { recursive: true })
    for (const plugin of lazyPlugins) cpSync(plugin.file, `dist/plugins/${plugin.id}.js`)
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
}

const sri = (file: string) =>
  `sha384-${createHash('sha384').update(readFileSync(file)).digest('base64')}`

export default defineConfig(({ mode }) => {
  if (mode === 'ui') {
    const config = bundle({
      entry: 'src/ui.ts',
      fileName: 'noah-ui',
      plugins: [copyLazyPlugins],
      define: { __NOAH_BUILTIN_PLUGINS__: manifests },
    })
    return {
      ...config,
      build: {
        ...config.build,
        rolldownOptions: {
          external: Object.keys(shared),
          output: { globals: shared },
        },
      },
    }
  }

  if (mode === 'bundle') {
    return bundle({
      entry: 'src/global.ts',
      name: 'Noah',
      fileName: 'noah',
      define: { __NOAH_UI_INTEGRITY__: sri('dist/noah-ui.js') },
    })
  }

  return library({
    entry: 'src/index.ts',
    define: { __NOAH_BUILTIN_PLUGINS__: [], __NOAH_UI_INTEGRITY__: '' },
  })
})
