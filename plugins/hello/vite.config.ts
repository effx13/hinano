import { bundle, library } from '@hinano/vite-config'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? bundle({ entry: 'src/register.ts', fileName: 'hello' })
    : library({ entry: 'src/index.ts' }),
)
