// A minimal custom SSR server on Vite middleware mode. `/` goes through transformIndexHtml like most SSR setups, `/raw` does not.
import { createServer as createHttpServer } from 'node:http'
import { hinano } from '@hinano/bundler-plugin/vite'
import { createServer } from 'vite'

const port = 5321
const vite = await createServer({
  appType: 'custom',
  server: { middlewareMode: true },
  plugins: [hinano()],
})

const page = (title) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <script type="module" src="/main.js"></script>
  </head>
  <body><h1>${title}</h1></body>
</html>`

const render = async (request, response) => {
  const url = request.url ?? '/'
  if (url !== '/' && url !== '/raw') {
    response.statusCode = 404
    return response.end('not found')
  }
  const html =
    url === '/raw'
      ? page('hinano + Vite SSR (raw)')
      : await vite.transformIndexHtml(url, page('hinano + Vite SSR'))
  response.setHeader('content-type', 'text/html; charset=utf-8')
  response.write(html.slice(0, 40))
  response.end(html.slice(40))
}

createHttpServer((request, response) => {
  vite.middlewares(request, response, () => {
    render(request, response).catch((error) => {
      vite.ssrFixStacktrace(error)
      response.statusCode = 500
      response.end(String(error.stack))
    })
  })
}).listen(port, () => console.log(`http://localhost:${port}/`))
