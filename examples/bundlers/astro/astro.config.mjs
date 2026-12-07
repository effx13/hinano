import { noah } from '@noah/bundler-plugin/astro'
import { defineConfig } from 'astro/config'

export default defineConfig({
  server: { port: 5327, host: 'localhost' },
  devToolbar: { enabled: false },
  integrations: [noah()],
})
