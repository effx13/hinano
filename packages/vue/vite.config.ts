import { defineConfig } from 'vite'
import { library } from '@hinano/vite-config'

export default defineConfig({
  ...library({ entry: { index: 'src/index.ts', production: 'src/production.ts' } }),
  test: { environment: 'happy-dom' },
})
