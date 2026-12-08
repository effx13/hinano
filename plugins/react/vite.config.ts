import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { bundle, library } from '@hinano/vite-config'
import type { Plugin, UserConfig } from 'vite'
import { defineConfig } from 'vitest/config'

const require = createRequire(import.meta.url)
const packageDir = (name: string) => dirname(require.resolve(`${name}/package.json`))

// Tree rows are virtualized at a fixed height taken from this constant. Let the frame raise
// it for touch screens (see src/frame/prepare.ts).
const touchRows: Plugin = {
  name: 'hinano:react-devtools-touch-rows',
  transform(code, id) {
    if (!/react-devtools-inline[\\/]dist[\\/]frontend\.js$/.test(id)) return
    const target = `'--line-height-data': '22px'`
    if (code.split(target).length !== 2) {
      throw new Error('react-devtools-inline changed: comfortable line height not found')
    }
    return code.replace(
      target,
      `'--line-height-data': globalThis.__HINANO_REACT_ROW_HEIGHT__ || '22px'`,
    )
  },
}

// The DevTools frontend needs experimental React; it only ever runs inside the panel's frame.
function frame(): UserConfig {
  const config = bundle({ entry: 'src/frame/entry.ts', fileName: 'frame', plugins: [touchRows] })
  return {
    ...config,
    resolve: {
      alias: { react: packageDir('react-exp'), 'react-dom': packageDir('react-dom-exp') },
    },
    build: { ...config.build, emptyOutDir: true, sourcemap: false },
  }
}

// dist/react.js inlines the frame bundle as text, so its notices belong in react.licenses.md.
const mergeFrameLicenses: Plugin = {
  name: 'hinano:frame-licenses',
  apply: 'build',
  closeBundle() {
    const frameLicenses = readFileSync('dist/frame.licenses.md', 'utf8')
    const frameNotices = frameLicenses.slice(Math.max(0, frameLicenses.indexOf('## ')))
    const own = readFileSync('dist/react.licenses.md', 'utf8')
    writeFileSync(
      'dist/react.licenses.md',
      `${own.trimEnd()}\n\n## Bundled in the DevTools frame\n\n${frameNotices}`,
    )
  },
}

const pageResolve = { alias: { react: resolve('src/react-shim.ts') } }

export default defineConfig(({ mode }) => {
  if (mode === 'frame') return frame()

  if (mode === 'bundle') {
    const config = bundle({
      entry: 'src/register.ts',
      fileName: 'react',
      plugins: [mergeFrameLicenses],
    })
    // The backend names hooks by matching function names in stack traces, so keep them.
    const output = { ...config.build?.rolldownOptions?.output, keepNames: true }
    return {
      ...config,
      resolve: pageResolve,
      build: { ...config.build, rolldownOptions: { ...config.build?.rolldownOptions, output } },
    }
  }

  const config = library({ entry: 'src/index.ts' })
  return {
    ...config,
    resolve: mode === 'test' ? undefined : pageResolve,
    build: { ...config.build, emptyOutDir: false },
    test: { environment: 'happy-dom' },
  }
})
