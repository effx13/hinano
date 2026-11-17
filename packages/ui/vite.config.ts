import { readdirSync } from 'node:fs'
import { library } from '@noah/vite-config'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

// Every top-level source file becomes its own `@noah/ui/<name>` entry.
const entry = Object.fromEntries(
  readdirSync('src')
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith('.d.ts'))
    .map((file) => [file.replace(/\.(ts|tsx)$/, ''), `src/${file}`]),
)

export default defineConfig({
  ...library({ entry, plugins: [solid({ solid: { delegateEvents: false } })] }),
  test: {
    environment: 'happy-dom',
  },
})
