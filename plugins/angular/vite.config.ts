import { bundle, library } from '@hinano/vite-config'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? bundle({ entry: 'src/register.ts', fileName: 'angular', shared: true })
    : {
        ...library({ entry: 'src/index.ts' }),
        resolve: { conditions: ['browser', 'development', 'import', 'default'] },
        test: {
          environment: 'happy-dom',
          server: { deps: { inline: [/solid-js/, /@hinano/, /packages[\\/](inspector|ui)/] } },
        },
      },
)
