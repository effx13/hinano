import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  server: { port: 5301, strictPort: true },
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        csp: resolve(import.meta.dirname, 'csp.html'),
        styles: resolve(import.meta.dirname, 'styles.html'),
        frame: resolve(import.meta.dirname, 'frame.html'),
      },
    },
  },
})
