import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'

const books = [
  { __typename: 'Book', id: '1', title: 'Dune' },
  { __typename: 'Book', id: '2', title: 'Hyperion' },
]

// A tiny GraphQL endpoint so the example sends real requests.
const graphql: Plugin = {
  name: 'graphql-endpoint',
  configureServer(server) {
    server.middlewares.use('/api/graphql', (request, response) => {
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => {
        const { query = '' } = JSON.parse(body || '{}') as { query?: string }
        const result = query.includes('broken')
          ? { data: null, errors: [{ message: 'Cannot query field "broken"' }] }
          : query.includes('addBook')
            ? { data: { addBook: { __typename: 'Book', id: '3', title: 'Ubik' } } }
            : { data: { books } }
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(result))
      })
    })
  },
}

const page = (name: string) => resolve(import.meta.dirname, `${name}.html`)

export default defineConfig({
  publicDir: resolve(import.meta.dirname, '../../packages/devtools/dist'),
  plugins: [svelte(), graphql],
  server: { port: 5310, strictPort: true },
  define: {
    __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  build: {
    rolldownOptions: {
      input: Object.fromEntries(
        ['vue', 'preact', 'solid', 'svelte', 'graphql'].map((name) => [name, page(name)]),
      ),
    },
  },
})
