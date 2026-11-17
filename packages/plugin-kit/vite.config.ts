import { library } from '@noah/vite-config'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  ...library({ entry: 'src/index.ts' }),
  test: {
    environment: 'happy-dom',
  },
})
