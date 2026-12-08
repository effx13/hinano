import { pluginHinano } from '@hinano/bundler-plugin/rsbuild'
import { defineConfig } from '@rsbuild/core'

export default defineConfig({
  html: { title: 'hinano + Rsbuild' },
  server: { port: 5324, strictPort: true, host: 'localhost' },
  dev: { client: { overlay: false } },
  plugins: [pluginHinano()],
})
