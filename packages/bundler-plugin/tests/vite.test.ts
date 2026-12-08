import { createServer as createHttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { build, createServer } from 'vite'
import { hinano } from '../src/vite'

const root = mkdtempSync(join(tmpdir(), 'hinano-vite-'))
writeFileSync(
  join(root, 'index.html'),
  '<!doctype html><html><head><title>x</title></head><body><script type="module" src="./main.js"></script></body></html>',
)
writeFileSync(join(root, 'main.js'), 'console.log("app")')

afterAll(() => rmSync(root, { recursive: true, force: true }))

const count = (html: string) => html.split('data-hinano-injected').length - 1

async function run(options: Parameters<typeof hinano>[0], outDir: string) {
  await build({ root, logLevel: 'silent', build: { outDir }, plugins: [hinano(options)] })
  return readFileSync(join(outDir, 'index.html'), 'utf8')
}

describe('vite plugin', () => {
  it('leaves production builds alone by default', async () => {
    const outDir = join(root, 'off')
    const html = await run({}, outDir)
    expect(html).not.toContain('hinano')
    expect(readdirSync(outDir)).not.toContain('__hinano')
  })

  it('injects the script first and emits the files when enabled', async () => {
    const outDir = join(root, 'on')
    const html = await run({ enabled: true, plugins: ['react'] }, outDir)
    expect(html).toMatch(
      /<head><script src="\/__hinano\/hinano\.js" data-hinano-injected data-plugins="react"><\/script><title>/,
    )
    expect(readdirSync(join(outDir, '__hinano'))).toEqual(
      expect.arrayContaining(['hinano.js', 'hinano-ui.js']),
    )
    expect(readdirSync(join(outDir, '__hinano', 'plugins')).length).toBeGreaterThan(0)
  })

  it('emits nothing for the cdn source', async () => {
    const outDir = join(root, 'cdn')
    const html = await run({ enabled: true, source: 'cdn' }, outDir)
    expect(html).toContain('https://cdn.jsdelivr.net/npm/@hinano/devtools@')
    expect(readdirSync(outDir)).not.toContain('__hinano')
  })
})

describe('vite dev server', () => {
  it('serves index.html with the script once and valid headers', async () => {
    const server = await createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, host: '127.0.0.1', ws: false },
      plugins: [hinano()],
    })
    await server.listen()
    try {
      const { port } = server.httpServer!.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        headers: { accept: 'text/html' },
      })
      const html = await response.text()
      expect(response.status).toBe(200)
      expect(count(html)).toBe(1)
      expect(html).toMatch(
        /<head><script src="\/__hinano\/hinano\.js" data-hinano-injected><\/script>/,
      )

      const script = await fetch(`http://127.0.0.1:${port}/__hinano/hinano.js`)
      expect(script.headers.get('content-type')).toContain('text/javascript')
    } finally {
      await server.close()
    }
  })

  it('injects into HTML rendered by a custom SSR server', async () => {
    const vite = await createServer({
      root,
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, ws: false },
      plugins: [hinano()],
    })
    const page = '<!doctype html><html><head><title>ssr</title></head><body>ok</body></html>'
    const http = createHttpServer((request, response) =>
      vite.middlewares(request, response, () => {
        response.writeHead(200, {
          'content-type': 'text/html',
          'content-length': Buffer.byteLength(page),
        })
        response.write(page.slice(0, 10))
        response.end(page.slice(10))
      }),
    )
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = http.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        headers: { accept: 'text/html' },
      })
      const html = await response.text()
      expect(response.status).toBe(200)
      expect(count(html)).toBe(1)
      expect(html).toContain(
        '<head><script src="/__hinano/hinano.js" data-hinano-injected></script><title>',
      )
      expect(html.endsWith('</html>')).toBe(true)
    } finally {
      http.close()
      await vite.close()
    }
  })
})
