import { library, panelBundle } from '@hinano/vite-config'
import type { Plugin } from 'vite'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

// The UI imports the capture code by package name so the script-tag build can share one copy.
const agentByName: Plugin = {
  name: 'hinano:agent-by-name',
  enforce: 'pre',
  apply: 'build',
  resolveId(id, importer) {
    if (id === './agent' && importer?.replace(/\\/g, '/').endsWith('/src/index.tsx')) {
      return { id: '@hinano/plugin-network/agent', external: true }
    }
  },
}

const plugins = [agentByName, solid({ solid: { delegateEvents: false } })]

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? panelBundle({ id: 'network', plugins })
    : {
        ...library({
          entry: { index: 'src/index.tsx', lazy: 'src/lazy.tsx', agent: 'src/agent/index.ts' },
          plugins,
        }),
        test: { environment: 'happy-dom' },
      },
)
