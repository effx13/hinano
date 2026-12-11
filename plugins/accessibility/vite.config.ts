import { appendFileSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { bundle, library } from '@hinano/vite-config'
import type { Plugin } from 'vite'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'

const EDITS: Array<[from: RegExp, to: string]> = [
  [/window\.axe = axe;/g, ''],
  [/typeof define === 'function' && define\.amd/g, 'false'],
  [/axe\.source = '\(' \+ axeFunction\.toString\(\)[^\n]*/g, ''],
  [/globalThis2\[SHARED\] \|\| defineGlobalProperty\(SHARED, \{\}\)/g, 'globalThis2[SHARED] || {}'],
  [/setDefaultFrameMessenger\(_respondable\);/g, ''],
  [
    /(function flattenTree\([^]*?var nodeName2 = [^\n]*)/,
    "$1\nif (nodeName2.slice(0, 7) === 'hinano-') return void 0;",
  ],
]

// axe-core is a script that announces itself to the page; this keeps its copy here private.
function privateAxe(): Plugin {
  return {
    name: 'hinano:private-axe',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0]!.replace(/\\/g, '/').endsWith('axe-core/axe.js')) return null
      return {
        code: EDITS.reduce((text, [from, to]) => {
          const next = text.replace(from, to)
          if (next === text) this.error(`axe-core changed: nothing matches ${from}`)
          return next
        }, code),
        map: null,
      }
    },
    closeBundle() {
      const dir = dirname(createRequire(import.meta.url).resolve('axe-core'))
      const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
      const thirdParty = readFileSync(join(dir, 'LICENSE-3RD-PARTY.txt'), 'utf8').trim()
      appendFileSync(
        'dist/accessibility.licenses.md',
        `\n## Source of axe-core\n\nhttps://github.com/dequelabs/axe-core/tree/v${version}, with the edits in https://github.com/effx13/hinano/blob/main/plugins/accessibility/vite.config.ts\n\n## Bundled inside axe-core\n\n${thirdParty}\n`,
      )
    },
  }
}

const plugins = [privateAxe(), solid({ solid: { delegateEvents: false } })]

export default defineConfig(({ mode }) => {
  if (mode === 'bundle') {
    const config = bundle({
      entry: 'src/register.ts',
      fileName: 'accessibility',
      plugins,
      shared: true,
    })
    const output = config.build!.rolldownOptions!.output as Record<string, unknown>
    output.comments = { legal: true }
    return config
  }
  const config = library({ entry: 'src/index.tsx', plugins })
  return {
    ...config,
    build: { ...config.build, license: { fileName: 'accessibility.licenses.md' } },
    test: { environment: 'happy-dom' },
  }
})
