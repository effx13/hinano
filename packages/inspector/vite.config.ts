import { library } from '@hinano/vite-config'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  ...library({ entry: 'src/index.tsx', plugins: [solid({ solid: { delegateEvents: false } })] }),
  resolve: { conditions: ['browser', 'development', 'import', 'default'] },
  test: {
    environment: 'happy-dom',
    server: { deps: { inline: [/solid-js/, /@hinano/, /packages[\\/](inspector|ui)/] } },
  },
})
