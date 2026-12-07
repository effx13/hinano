import { noah } from '@noah/bundler-plugin/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [noah()],
})
