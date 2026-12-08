import { bundle, frameLicenses, library } from '@hinano/vite-config'
import { defineConfig } from 'vitest/config'

// The panel runs inside an iframe, so it is built first and inlined into the plugin as text.
const frameDir = 'node_modules/.hinano-frame'

export default defineConfig(({ mode }) => {
  if (mode === 'frame') {
    const config = bundle({ entry: 'src/frame.ts', fileName: 'frame' })
    return { ...config, build: { ...config.build, outDir: frameDir, sourcemap: false } }
  }

  if (mode === 'bundle') {
    return bundle({
      entry: 'src/register.ts',
      fileName: 'tanstack-router',
      plugins: [
        frameLicenses({
          frameDir,
          fileName: 'tanstack-router',
          vendored: ['@tanstack/router-devtools-core'],
        }),
      ],
    })
  }

  return {
    ...library({ entry: 'src/index.ts' }),
    test: { environment: 'happy-dom' },
  }
})
