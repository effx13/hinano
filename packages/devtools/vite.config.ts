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

export default defineConfig(({ mode }) => {
  if (mode === 'bundle') {
    return bundle({
      entry: 'src/global.ts',
      name: 'Noah',
      fileName: 'noah',
      plugins: [copyLazyPlugins],
      define: {
        __NOAH_BUILTIN_PLUGINS__: lazyPlugins.map(({ id, name, description, hook, integrity }) => ({
          id,
          name,
          description,
          hook,
          integrity,
        })),
      },
    })
  }

  return library({ entry: 'src/index.ts', define: { __NOAH_BUILTIN_PLUGINS__: [] } })
})
