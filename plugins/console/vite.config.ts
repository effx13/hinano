import { library } from '@hinano/vite-config'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

const config = library({
  entry: 'src/index.tsx',
  plugins: [solid({ solid: { delegateEvents: false } })],
})

export default defineConfig({
  ...config,
  build: { ...config.build, cssMinify: true },
  test: {
    environment: 'happy-dom',
  },
})
