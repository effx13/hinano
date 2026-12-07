import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  server: { port: 5309, strictPort: true },
  preview: { port: 5319, strictPort: true },
})
