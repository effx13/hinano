import { defineConfig } from 'vitest/config'
import { library } from '@hinano/vite-config'

export default defineConfig({
  ...library({ entry: 'src/index.ts' }),
  test: {
    environment: 'happy-dom',
  },
})
