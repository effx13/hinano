import { cpSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { bundle, library, readPackage } from '@noah/vite-config'
import type { Plugin } from 'vite'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

const workspaceDeps = Object.entries(readPackage().devDependencies ?? {})
  .filter(([, range]) => range.startsWith('workspace:'))
  .map(([name]) => name)

const builtins = workspaceDeps.flatMap((name) => {
  const dir = resolve('node_modules', name)
  const plugin = readPackage(dir).noah?.plugin
  return plugin ? [{ ...plugin, file: resolve(dir, plugin.bundle) }] : []
})

const solidOptions = { solid: { delegateEvents: false } }

const copyBuiltins: Plugin = {
  name: 'noah:builtin-plugins',
  apply: 'build',
  closeBundle() {
    mkdirSync('dist/plugins', { recursive: true })
    for (const plugin of builtins) cpSync(plugin.file, `dist/plugins/${plugin.id}.js`)
  },
}

export default defineConfig(({ mode }) => {
  if (mode === 'bundle') {
    return bundle({
      entry: 'src/global.ts',
      name: 'Noah',
      fileName: 'noah',
      plugins: [solid(solidOptions), copyBuiltins],
      define: {
        __NOAH_BUILTIN_PLUGINS__: builtins.map(({ id, name, description, hook }) => ({
          id,
          name,
          description,
          hook,
        })),
      },
    })
  }
  return {
    ...library({
      entry: 'src/index.ts',
      plugins: [solid(solidOptions)],
      define: { __NOAH_BUILTIN_PLUGINS__: [] },
    }),
    test: {
      environment: 'happy-dom',
    },
  }
})
