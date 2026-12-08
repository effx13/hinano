import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

// 1×1 red PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
)

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((done) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => done(Buffer.concat(chunks).toString('utf8')))
  })
}

const routes: Record<string, Handler> = {
  '/api/json': (_request, response) => {
    response.setHeader('content-type', 'application/json')
    response.setHeader('x-demo', 'hinano')
    response.end(
      JSON.stringify({
        users: [
          { id: 1, name: 'Ada' },
          { id: 2, name: 'Linus' },
        ],
        total: 2,
      }),
    )
  },
  '/api/html': (_request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8')
    response.end(
      '<!doctype html><h1>Hello from the server</h1><script>parent.hacked = true</script>',
    )
  },
  '/api/image.png': (_request, response) => {
    response.setHeader('content-type', 'image/png')
    response.end(PIXEL)
  },
  '/api/slow': (_request, response, url) => {
    setTimeout(
      () => {
        response.setHeader('content-type', 'text/plain')
        response.end('finally')
      },
      Number(url.searchParams.get('ms') ?? 1500),
    )
  },
  '/api/error': (_request, response) => {
    response.statusCode = 500
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ error: 'Internal Server Error' }))
  },
  '/api/echo': async (request, response) => {
    const body = await readBody(request)
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ method: request.method, headers: request.headers, body }))
  },
  '/api/beacon': (_request, response) => {
    response.statusCode = 204
    response.end()
  },
  '/api/events': (request, response) => {
    response.setHeader('content-type', 'text/event-stream')
    response.setHeader('cache-control', 'no-cache')
    let count = 0
    const timer = setInterval(() => {
      count++
      response.write(
        count % 2
          ? `data: tick ${count}\n\n`
          : `event: tock\nid: ${count}\ndata: tock ${count}\n\n`,
      )
      if (count >= 4) {
        clearInterval(timer)
        response.end()
      }
    }, 200)
    request.on('close', () => clearInterval(timer))
  },
}

function frame(text: string): Buffer {
  const payload = Buffer.from(text)
  const header =
    payload.length < 126
      ? Buffer.from([0x81, payload.length])
      : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255])
  return Buffer.concat([header, payload])
}

// Minimal WebSocket echo server for text frames, so the example needs no dependencies.
function echoSocket(request: IncomingMessage, socket: Duplex) {
  const accept = createHash('sha1')
    .update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  )
  socket.write(frame('welcome'))

  socket.on('data', (data: Buffer) => {
    const opcode = data[0]! & 0x0f
    if (opcode === 8) {
      socket.end(Buffer.from([0x88, 0]))
      return
    }
    let length = data[1]! & 0x7f
    let offset = 2
    if (length === 126) {
      length = data.readUInt16BE(2)
      offset = 4
    }
    const mask = data.subarray(offset, offset + 4)
    const payload = Buffer.from(data.subarray(offset + 4, offset + 4 + length))
    for (let index = 0; index < payload.length; index++) payload[index]! ^= mask[index % 4]!
    if (opcode === 1) socket.write(frame(`echo: ${payload.toString('utf8')}`))
  })
  socket.on('error', () => undefined)
}

const demoServer: Plugin = {
  name: 'hinano:network-demo',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url ?? '/', 'http://localhost')
      const handler = routes[url.pathname]
      if (handler) handler(request, response, url)
      else next()
    })
    server.httpServer?.on('upgrade', (request: IncomingMessage, socket: Duplex) => {
      if (request.url?.startsWith('/ws-echo')) echoSocket(request, socket)
    })
  },
}

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  plugins: [demoServer],
  server: { port: 5302, strictPort: true },
})
