import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { build } from 'vite'
import noah from '../src/vite'

const root = mkdtempSync(join(tmpdir(), 'noah-vite-'))
writeFileSync(
  join(root, 'index.html'),
  '<!doctype html><html><head><title>x</title></head><body><script type="module" src="./main.js"></script></body></html>',
)
writeFileSync(join(root, 'main.js'), 'console.log("app")')

afterAll(() => rmSync(root, { recursive: true, force: true }))

async function run(options: Parameters<typeof noah>[0], outDir: string) {
  await build({ root, logLevel: 'silent', build: { outDir }, plugins: [noah(options)] })
  return readFileSync(join(outDir, 'index.html'), 'utf8')
}

describe('vite plugin', () => {
  it('leaves production builds alone by default', async () => {
    const outDir = join(root, 'off')
    const html = await run({}, outDir)
    expect(html).not.toContain('noah')
    expect(readdirSync(outDir)).not.toContain('__noah')
  })

  it('injects the script first and emits the files when enabled', async () => {
    const outDir = join(root, 'on')
    const html = await run({ enabled: true, plugins: ['react'] }, outDir)
    expect(html).toMatch(
      /<head><script src="\/__noah\/noah\.js" data-noah-injected data-plugins="react"><\/script><title>/,
    )
    expect(readdirSync(join(outDir, '__noah'))).toEqual(
      expect.arrayContaining(['noah.js', 'noah-ui.js']),
    )
    expect(readdirSync(join(outDir, '__noah', 'plugins')).length).toBeGreaterThan(0)
  })

  it('emits nothing for the cdn source', async () => {
    const outDir = join(root, 'cdn')
    const html = await run({ enabled: true, source: 'cdn' }, outDir)
    expect(html).toContain('https://cdn.jsdelivr.net/npm/@noah/devtools@')
    expect(readdirSync(outDir)).not.toContain('__noah')
  })
})
