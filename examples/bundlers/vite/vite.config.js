import { hinano } from '@hinano/bundler-plugin/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [hinano()],
})
