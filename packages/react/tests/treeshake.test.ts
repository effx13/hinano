import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { build } from 'vite'

const root = mkdtempSync(join(resolve(import.meta.dirname, '..'), '.treeshake-'))
writeFileSync(
  join(root, 'main.js'),
  "import { HinanoDevtools } from '@hinano/react'\nimport '@hinano/react/hook'\nwindow.app = HinanoDevtools\n",
)

afterAll(() => rmSync(root, { recursive: true, force: true }))

async function bundle(mode: 'production' | 'development') {
  const outDir = join(root, mode)
  await build({
    root,
    mode,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
    build: {
      outDir,
      minify: mode === 'production',
      lib: { entry: join(root, 'main.js'), formats: ['es'] },
      rolldownOptions: { external: ['react'] },
    },
  })
  const files = readdirSync(outDir).filter((name) => name.endsWith('.js'))
  return { files, code: files.map((name) => readFileSync(join(outDir, name), 'utf8')).join('\n') }
}

describe('tree shaking', () => {
  it('drops every hinano module from production builds', async () => {
    const { files, code } = await bundle('production')
    expect(files).toHaveLength(1)
    expect(code).not.toMatch(/hinano|installHooks|__REACT_DEVTOOLS_GLOBAL_HOOK__/i)
  }, 60_000)

  it('loads hinano lazily in development builds', async () => {
    const { files, code } = await bundle('development')
    expect(files.length).toBeGreaterThan(1)
    expect(code).toContain('__REACT_DEVTOOLS_GLOBAL_HOOK__')
  }, 60_000)
})
