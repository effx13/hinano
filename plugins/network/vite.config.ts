import { library } from '@noah/vite-config'
import type { Plugin } from 'vite'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

// The UI imports the capture code by package name so the script-tag build can share one copy.
const agentByName: Plugin = {
  name: 'noah:agent-by-name',
  enforce: 'pre',
  apply: 'build',
  resolveId(id, importer) {
    if (id === './agent' && importer?.replace(/\\/g, '/').endsWith('/src/index.tsx')) {
      return { id: '@noah/plugin-network/agent', external: true }
    }
  },
}

export default defineConfig({
  ...library({
    entry: { index: 'src/index.tsx', agent: 'src/agent/index.ts' },
    plugins: [agentByName, solid({ solid: { delegateEvents: false } })],
  }),
  test: {
    environment: 'happy-dom',
  },
})
