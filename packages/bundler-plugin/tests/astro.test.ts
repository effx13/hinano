import { describe, expect, it } from 'vitest'
import { createHinanoMiddleware } from '../src/astro-middleware'

const tag = '<script src="/__hinano/hinano.js" data-hinano-injected></script>'
const onRequest = createHinanoMiddleware(tag)

function streamed(chunks: string[], type = 'text/html; charset=utf-8') {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return () => Promise.resolve(new Response(body, { headers: { 'content-type': type } }))
}

describe('astro middleware', () => {
  it('injects into a streamed document once, first in head', async () => {
    const response = await onRequest(
      {},
      streamed([
        '<!doctype html><html lang="en"><he',
        'ad><title>x</title>',
        '</head><body/></html>',
      ]),
    )
    expect(await response.text()).toBe(
      `<!doctype html><html lang="en"><head>${tag}<title>x</title></head><body/></html>`,
    )
  })

  it('leaves fragments and other content types alone', async () => {
    const fragment = await onRequest({}, streamed(['<li>partial</li>']))
    expect(await fragment.text()).toBe('<li>partial</li>')
    const json = await onRequest({}, streamed(['{"head":"<head>"}'], 'application/json'))
    expect(await json.text()).toBe('{"head":"<head>"}')
  })
})
