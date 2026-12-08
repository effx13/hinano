import { library } from '@hinano/vite-config'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  ...library({ entry: { index: 'src/index.ts', auto: 'src/auto.ts' } }),
  test: {
    environment: 'happy-dom',
  },
})
