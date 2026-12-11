import { bundledEntries, library, usePublicNames } from '@hinano/vite-config'
import { defineConfig } from 'vitest/config'

const entries = bundledEntries().map(({ path, js }) => [path, js])

const config = library({
  entry: { index: 'src/index.ts', ...Object.fromEntries(entries) },
  plugins: [usePublicNames()],
})

export default defineConfig({
  ...config,
  build: {
    ...config.build,
    rolldownOptions: { external: (id) => id.startsWith('@hinano/plugin-kit/') },
  },
  test: {
    environment: 'happy-dom',
  },
})
