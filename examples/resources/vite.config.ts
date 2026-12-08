import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

const big = Array.from(
  { length: 12_000 },
  (_, index) => `function line${index}(value) { return value + ${index} } // line ${index + 1}`,
).join('\n')

const minified = Array.from(
  { length: 400 },
  (_, index) => `function m${index}(a,b){if(a>b){return "m${index}"}else{return b*${index}}};`,
).join('')

const generated: Record<string, string> = {
  '/generated/big.js': big,
  '/generated/min.js': minified,
}

const serveGenerated: Plugin = {
  name: 'hinano-example:generated',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url === '/generated/missing.js') {
        response.statusCode = 404
        return response.end('Not found')
      }
      const body = generated[request.url ?? '']
      if (body === undefined) return next()
      response.setHeader('content-type', 'text/javascript')
      response.end(body)
    })
  },
}

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  plugins: [serveGenerated],
  server: { port: 5303, strictPort: true },
})
