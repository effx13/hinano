import { pluginNoah } from '@noah/bundler-plugin/rsbuild'
import { defineConfig } from '@rsbuild/core'

export default defineConfig({
  html: { title: 'noah + Rsbuild' },
  server: { port: 5324, strictPort: true, host: 'localhost' },
  dev: { client: { overlay: false } },
  plugins: [pluginNoah()],
})
