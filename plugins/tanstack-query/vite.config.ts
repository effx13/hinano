import { bundle, library } from '@noah/vite-config'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? bundle({ entry: 'src/register.ts', fileName: 'tanstack-query' })
    : library({ entry: 'src/index.ts' }),
)
