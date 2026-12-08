import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'
import { devtoolsFiles, scriptUrl, serveDevtoolsFiles, servesLocalFiles } from './files'
import { canInject, injectIntoDocument, injectIntoHtml, scriptAttributes, scriptTag } from './html'
import { isEnabled, resolveOptions } from './options'
import type { HinanoBundlerOptions, ResolvedOptions } from './options'

export type { HinanoBundlerOptions } from './options'

type Next = (error?: unknown) => void

const toText = (chunk: unknown, encoding?: unknown) =>
  typeof chunk === 'string'
    ? chunk
    : Buffer.from(chunk as Uint8Array).toString(
        typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8',
      )

type HeaderValue = string | number | readonly string[]

function headerEntries(headers: unknown): Array<[string, HeaderValue]> {
  if (!headers || typeof headers !== 'object') return []
  if (!Array.isArray(headers)) return Object.entries(headers as Record<string, HeaderValue>)
  if (headers.every((entry) => Array.isArray(entry))) {
    return (headers as Array<[string, HeaderValue]>).map(([name, value]) => [name, value])
  }
  const entries: Array<[string, HeaderValue]> = []
  for (let index = 0; index + 1 < headers.length; index += 2) {
    entries.push([String(headers[index]), headers[index + 1] as HeaderValue])
  }
  return entries
}

// SSR frameworks on Vite (SvelteKit, Nuxt, Remix, Qwik, Astro) render HTML in their own
// middleware, which transformIndexHtml never sees, so patch the response stream instead.
function rewriteHtmlResponses(server: ViteDevServer, tag: string) {
  server.middlewares.use((request: IncomingMessage, response: ServerResponse, next: Next) => {
    if (request.method !== 'GET' || !request.headers.accept?.includes('text/html')) return next()

    const writeHead = response.writeHead.bind(response) as (...args: unknown[]) => ServerResponse
    const write = response.write.bind(response) as (...args: unknown[]) => boolean
    const end = response.end.bind(response) as (...args: unknown[]) => ServerResponse

    let decided = false
    let html = false
    let done = false
    let buffer = ''

    const decide = () => {
      if (decided) return
      decided = true
      const type = String(response.getHeader('content-type') ?? '')
      html = type.includes('text/html') && !response.getHeader('content-encoding')
      if (html) response.removeHeader('content-length')
    }

    response.writeHead = ((status: number, ...rest: unknown[]) => {
      const reason = typeof rest[0] === 'string' ? rest[0] : undefined
      const headers = reason === undefined ? rest[0] : rest[1]
      for (const [name, value] of headerEntries(headers)) response.setHeader(name, value)
      decide()
      return reason === undefined ? writeHead(status) : writeHead(status, reason)
    }) as ServerResponse['writeHead']

    response.write = ((chunk: unknown, encoding?: unknown, callback?: unknown) => {
      decide()
      if (!html || done) return write(chunk, encoding, callback)
      buffer += toText(chunk, encoding)
      const finish = typeof encoding === 'function' ? encoding : callback
      if (canInject(buffer) || buffer.length > 65_536) {
        done = true
        const out = injectIntoDocument(buffer, tag)
        buffer = ''
        return write(out, finish)
      }
      if (typeof finish === 'function') (finish as () => void)()
      return true
    }) as ServerResponse['write']

    response.end = ((chunk?: unknown, encoding?: unknown, callback?: unknown) => {
      decide()
      if (!html || done) return end(chunk, encoding, callback)
      done = true
      if (chunk !== undefined && typeof chunk !== 'function') buffer += toText(chunk, encoding)
      const finished = [chunk, encoding, callback].find((value) => typeof value === 'function')
      return end(injectIntoDocument(buffer, tag), finished)
    }) as ServerResponse['end']

    next()
  })
}

function createVitePlugin(options: ResolvedOptions): Plugin {
  let active = false
  let command: 'serve' | 'build' = 'serve'
  let base = '/'
  let tag = ''

  return {
    name: 'hinano',

    configResolved(config) {
      command = config.command
      base = config.base || '/'
      active = isEnabled(options, { bundler: 'vite', command, mode: config.mode })
      tag = scriptTag(scriptAttributes(options, scriptUrl(options, base)))
    },

    configureServer(server) {
      if (!active) return
      if (servesLocalFiles(options))
        serveDevtoolsFiles(server.middlewares, `${base}${options.path}`)
      rewriteHtmlResponses(server, tag)
    },

    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return active ? injectIntoHtml(html, tag) : html
      },
    },

    generateBundle() {
      if (!active || command !== 'build' || !servesLocalFiles(options)) return
      for (const file of devtoolsFiles()) {
        this.emitFile({
          type: 'asset',
          fileName: `${options.path}${file.name}`,
          source: readFileSync(file.path),
        })
      }
    },
  }
}

/**
 * Adds hinano to a Vite app. Works with plain Vite apps and with frameworks built on Vite
 * that render HTML themselves during development, such as SvelteKit, Remix, React Router,
 * Qwik and SolidStart.
 *
 * During `vite dev` the plugin serves the hinano files from the dev server and adds a
 * `<script>` to the start of `<head>` of every HTML page, including pages rendered on the
 * server. During `vite build` it is a no-op unless {@link HinanoBundlerOptions.enabled} says
 * otherwise; when enabled, it emits the files into the build output and adds the script to
 * `index.html` and the other HTML entries.
 *
 * Server-rendered frameworks only get the script in production builds if their HTML goes
 * through Vite (`index.html`). For the rest, add the script yourself with
 * {@link hinanoScriptTag} from `@hinano/bundler-plugin`, or use the Nuxt module or Astro
 * integration.
 *
 * @param options - When and how hinano is added. See {@link HinanoBundlerOptions}.
 * @returns A Vite plugin. Order in `plugins` does not matter.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import react from '@vitejs/plugin-react'
 * import hinano from '@hinano/bundler-plugin/vite'
 * import { defineConfig } from 'vite'
 *
 * export default defineConfig({
 *   plugins: [react(), hinano({ plugins: ['react'] })],
 * })
 * ```
 */
export default function hinano(options?: HinanoBundlerOptions): Plugin {
  return createVitePlugin(resolveOptions(options))
}

export { hinano }
