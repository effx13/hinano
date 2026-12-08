import { bundle, library } from '@hinano/vite-config'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

const plugins = [solid({ solid: { delegateEvents: false } })]

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? bundle({ entry: 'src/register.ts', fileName: 'graphql', plugins, shared: true })
    : {
        ...library({ entry: 'src/index.tsx', plugins }),
        resolve: { conditions: ['browser', 'development', 'import', 'default'] },
        test: {
          environment: 'happy-dom',
          server: { deps: { inline: [/solid-js/, /@hinano/, /packages[\\/]ui/] } },
        },
      },
)
