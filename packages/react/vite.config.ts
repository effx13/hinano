import { defineConfig } from 'vite'
import { library } from '@hinano/vite-config'

const config = library({
  entry: { index: 'src/index.ts', production: 'src/production.ts', hook: 'src/hook.ts' },
})

export default defineConfig({
  ...config,
  build: {
    ...config.build,
    rolldownOptions: {
      ...config.build?.rolldownOptions,
      output: { banner: (chunk) => (chunk.name === 'hook' ? '' : "'use client';") },
    },
  },
  resolve: { conditions: ['browser', 'development', 'import', 'default'] },
  test: { environment: 'happy-dom', server: { deps: { inline: [/solid-js/, /@hinano/] } } },
})
