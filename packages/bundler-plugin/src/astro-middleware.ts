import { canInject, injectIntoDocument } from './html'

type Next = () => Promise<Response>

const LIMIT = 65_536

/**
 * Creates the Astro middleware that the hinano Astro integration registers. It adds `tag` to
 * the start of `<head>` of every HTML response: pages rendered on demand, prerendered pages
 * during `astro build`, and every page of `astro dev`. Streaming responses keep streaming;
 * only the start of the document is held back until `<head>` has arrived.
 *
 * You do not need to call this yourself; `@hinano/bundler-plugin/astro` wires it up. It only
 * relies on web streams, so it runs on Node and on edge adapters alike.
 *
 * @param tag - The complete hinano `<script>` tag.
 * @returns An Astro `onRequest` middleware handler.
 */
export function createHinanoMiddleware(tag: string) {
  return async function onRequest(_context: unknown, next: Next): Promise<Response> {
    const response = await next()
    const type = response.headers.get('content-type') ?? ''
    if (!type.includes('text/html') || !response.body || response.headers.has('content-encoding')) {
      return response
    }

    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    let buffer = ''
    let done = false

    const body = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          if (done) return controller.enqueue(chunk)
          buffer += decoder.decode(chunk, { stream: true })
          if (!canInject(buffer) && buffer.length < LIMIT) return
          done = true
          controller.enqueue(encoder.encode(injectIntoDocument(buffer, tag)))
          buffer = ''
        },
        flush(controller) {
          if (done) return
          buffer += decoder.decode()
          controller.enqueue(encoder.encode(injectIntoDocument(buffer, tag)))
        },
      }),
    )

    const headers = new Headers(response.headers)
    headers.delete('content-length')
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
}
