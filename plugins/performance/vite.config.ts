import { library, panelBundle } from '@hinano/vite-config'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

const plugins = [solid({ solid: { delegateEvents: false } })]

export default defineConfig(({ mode }) =>
  mode === 'bundle'
    ? panelBundle({ id: 'performance', plugins })
    : {
        ...library({ entry: { index: 'src/index.tsx', lazy: 'src/lazy.tsx' }, plugins }),
        test: { environment: 'happy-dom' },
      },
)
