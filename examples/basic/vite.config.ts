import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  server: { port: 5300, strictPort: true },
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        esm: resolve(import.meta.dirname, 'esm.html'),
        bookmarklet: resolve(import.meta.dirname, 'bookmarklet.html'),
        desktop: resolve(import.meta.dirname, 'desktop.html'),
        csp: resolve(import.meta.dirname, 'csp.html'),
      },
    },
  },
})
