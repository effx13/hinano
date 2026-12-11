// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { patchFetch } from '../src/fetch'
import { createEngine, createFetch } from './helpers'

const rule = (extra: object) => ({ rules: [{ pattern: '/api', ...extra }] })

function setup(
  settings: object,
  respond: (request: Request) => Response | Promise<Response> = () => new Response('real'),
) {
  const page = createFetch(respond)
  const engine = createEngine(settings)
  const stop = patchFetch(page.win, engine)
  return { ...page, engine, stop, fetch: page.win.fetch.bind(undefined) }
}

const elapsed = async (run: () => Promise<unknown>) => {
  const start = performance.now()
  await run()
  return performance.now() - start
}

describe('passing through', () => {
  it('hands over the same arguments and promise without conditions', async () => {
    const page = createFetch(() => new Response('x'))
    const native = vi.fn<() => Promise<Response>>(() => Promise.resolve(new Response('x')))
    page.win.fetch = native as never
    patchFetch(page.win, createEngine())
    const init = { method: 'POST', body: 'a' }
    await page.win.fetch('/api', init)
    expect(native.mock.calls[0]).toEqual(['/api', init])
    expect((native.mock.calls[0] as unknown[])[1]).toBe(init)
  })

  it('keeps Request objects and streaming bodies intact under throttling', async () => {
    let body = ''
    const { fetch, calls } = setup({ preset: 'custom', custom: { latency: 5 } })
    const request = new Request('https://app.test/api', {
      method: 'PUT',
      headers: { 'x-a': '1' },
      body: new Blob(['streamed']).stream(),
      duplex: 'half',
    } as RequestInit)
    await fetch(request)
    expect(request.bodyUsed).toBe(true)
    expect(calls[0]!.method).toBe('PUT')
    expect(calls[0]!.headers.get('x-a')).toBe('1')
    body = await calls[0]!.text()
    expect(body).toBe('streamed')
  })

  it('lets the browser reject invalid calls', async () => {
    const page = createFetch(() => new Response('x'))
    page.win.fetch = (() => Promise.reject(new TypeError('native'))) as never
    patchFetch(page.win, createEngine(rule({ action: 'block' })))
    await expect(page.win.fetch('http://')).rejects.toThrow('native')
    await expect((page.win.fetch as () => Promise<unknown>)()).rejects.toThrow('native')
  })

  it('looks like the function it wraps', () => {
    const { win } = setup({})
    expect(win.fetch.name).toBe('fetch')
  })
})

describe('rules', () => {
  it('blocks with the error fetch gives and never sends the request', async () => {
    const { fetch, calls, engine } = setup(rule({ action: 'block' }))
    const error = await fetch('/api/x').catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(TypeError)
    expect((error as Error).message).toBe('Failed to fetch')
    expect(calls).toHaveLength(0)
    expect(engine.lines).toEqual([
      'Fetch GET https://app.test/api/x',
      'fail net::ERR_BLOCKED_BY_CLIENT',
    ])
    expect(await (await fetch('/other')).text()).toBe('real')
  })

  it('matches the method of Request objects and init', async () => {
    const { fetch, calls } = setup(rule({ action: 'block', method: 'DELETE' }))
    await fetch('/api')
    await expect(fetch('/api', { method: 'delete' })).rejects.toThrow('Failed to fetch')
    const request = new Request('https://app.test/api', { method: 'DELETE' })
    await expect(fetch(request)).rejects.toThrow('Failed to fetch')
    await fetch(request, { method: 'GET' })
    expect(calls).toHaveLength(2)
  })

  it('mocks a response with its URL, type, headers and status', async () => {
    const { fetch, engine } = setup(
      rule({ action: 'mock', status: 201, contentType: 'application/json', body: '{"a":1}' }),
    )
    const response = await fetch('/api/x#hash')
    expect(response).toBeInstanceOf(Response)
    expect(response.status).toBe(201)
    expect(response.ok).toBe(true)
    expect(response.url).toBe('https://app.test/api/x')
    expect(response.type).toBe('basic')
    expect(response.redirected).toBe(false)
    expect(response.headers.get('content-type')).toBe('application/json')
    const clone = response.clone()
    expect(clone.url).toBe(response.url)
    expect(await response.json()).toEqual({ a: 1 })
    expect(await clone.text()).toBe('{"a":1}')
    expect(engine.lines.slice(-1)[0]).toBe('reply 201')
    expect((await fetch('https://other.test/api')).type).toBe('cors')
  })

  it('fails with a status', async () => {
    const { fetch } = setup(rule({ action: 'fail', status: 503 }))
    const response = await fetch('/api')
    expect([response.status, response.ok, await response.text()]).toEqual([503, false, ''])
  })

  it('answers statuses and methods that have no body', async () => {
    const { fetch } = setup(rule({ action: 'mock', status: 204, body: 'ignored' }))
    expect((await fetch('/api')).body).toBeNull()
    const head = setup(rule({ action: 'mock', body: 'ignored' }))
    expect((await head.fetch('/api', { method: 'HEAD' })).body).toBeNull()
  })

  it('delays the response, not the request', async () => {
    const { fetch, calls } = setup(rule({ action: 'delay', delay: 60 }))
    const started = performance.now()
    const pending = fetch('/api')
    expect(calls).toHaveLength(1)
    await pending
    expect(performance.now() - started).toBeGreaterThan(50)
  })

  it('does not add the delay to a response that is already slower', async () => {
    const slow = () => new Promise<Response>((done) => setTimeout(done, 80, new Response('x')))
    const { fetch } = setup(rule({ action: 'delay', delay: 40 }), slow)
    expect(await elapsed(() => fetch('/api'))).toBeLessThan(115)
  })

  it('passes network errors on', async () => {
    const { fetch } = setup(rule({ action: 'delay', delay: 20 }), () =>
      Promise.reject(new TypeError('down')),
    )
    await expect(fetch('/api')).rejects.toThrow('down')
  })
})

describe('abort', () => {
  it.each([
    ['delay', {}],
    ['mock', { preset: 'custom', custom: { latency: 5000 } }],
  ])('rejects with AbortError while a %s waits', async (action, extra) => {
    const { fetch } = setup({ ...rule({ action, delay: 5000 }), ...extra })
    const controller = new AbortController()
    const pending = fetch('/api', { signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    const error = await pending.catch((reason: unknown) => reason)
    expect((error as Error).name).toBe('AbortError')
  })

  it('rejects at once with a custom reason when already aborted', async () => {
    const { fetch, engine } = setup(rule({ action: 'mock' }))
    const signal = AbortSignal.abort('stop')
    await expect(fetch('/api', { signal })).rejects.toBe('stop')
    expect(engine.lines.slice(-1)[0]).toBe('fail net::ERR_ABORTED canceled')
  })

  it('follows the signal of a Request object', async () => {
    const { fetch } = setup(rule({ action: 'delay', delay: 5000 }))
    const controller = new AbortController()
    const pending = fetch(new Request('https://app.test/api', { signal: controller.signal }))
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('errors a body that is still arriving', async () => {
    const { fetch } = setup(
      { preset: 'custom', custom: { download: 8 } },
      () => new Response('x'.repeat(10_000)),
    )
    const controller = new AbortController()
    const response = await fetch('/api', { signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    await expect(response.text()).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('download speed', () => {
  // 80 kbps is 10 bytes a millisecond, so 1000 bytes take 100 ms.
  const slow = { preset: 'custom', custom: { download: 80 } }

  it('spreads the body over time and keeps it intact', async () => {
    const bytes = new Uint8Array(3000).map((_, index) => index % 251)
    const { fetch } = setup(slow, () => new Response(bytes))
    const start = performance.now()
    const response = await fetch('/api')
    expect(performance.now() - start).toBeLessThan(150)
    const reader = response.body!.getReader()
    const chunks: number[] = []
    for (let item = await reader.read(); !item.done; item = await reader.read()) {
      chunks.push(...item.value)
    }
    expect(chunks).toEqual([...bytes])
    expect(performance.now() - start).toBeGreaterThan(250)
  })

  it('shares the speed between requests', async () => {
    const { fetch } = setup(slow, () => new Response(new Uint8Array(1000)))
    const load = async () => (await fetch('/api')).arrayBuffer()
    expect(await elapsed(() => Promise.all([load(), load(), load()]))).toBeGreaterThan(250)
  })

  it('keeps url, redirected, status, headers and clone', async () => {
    const real = () => {
      const response = new Response('body', {
        status: 206,
        statusText: 'Part',
        headers: { 'x-a': '1' },
      })
      Object.defineProperty(response, 'url', { value: 'https://app.test/final' })
      Object.defineProperty(response, 'redirected', { value: true })
      return response
    }
    const { fetch } = setup(slow, real)
    const response = await fetch('/api')
    expect(response.url).toBe('https://app.test/final')
    expect(response.redirected).toBe(true)
    expect([response.status, response.statusText]).toEqual([206, 'Part'])
    expect(response.headers.get('x-a')).toBe('1')
    const clone = response.clone()
    expect(clone.redirected).toBe(true)
    expect(await Promise.all([response.text(), clone.text()])).toEqual(['body', 'body'])
    expect(response.bodyUsed).toBe(true)
  })

  it('supports byte readers like a native body', async () => {
    const { fetch } = setup(slow, () => new Response('hello'))
    const reader = (await fetch('/api')).body!.getReader({ mode: 'byob' })
    let text = ''
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read(new Uint8Array(2))
      if (done) break
      text += new TextDecoder().decode(value)
    }
    expect(text).toBe('hello')
  })

  it('stops the download when the page cancels', async () => {
    const cancel = vi.fn<(reason: unknown) => void>()
    const { fetch } = setup(
      slow,
      () =>
        new Response(new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(100)), cancel })),
    )
    await (await fetch('/api')).body!.cancel('done')
    expect(cancel).toHaveBeenCalledWith('done')
  })

  it('returns responses without a readable body unchanged', async () => {
    const empty = new Response(null, { status: 204 })
    const opaque = Response.error()
    const queue = [empty, opaque]
    const { fetch } = setup(slow, () => queue.shift()!)
    expect(await fetch('/api')).toBe(empty)
    expect(await fetch('/api')).toBe(opaque)
  })

  it('passes errors in the middle of a body on', async () => {
    const { fetch } = setup(
      slow,
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array(10))
              setTimeout(() => c.error(new TypeError('cut')), 20)
            },
          }),
        ),
    )
    await expect((await fetch('/api')).text()).rejects.toThrow('cut')
  })

  it('speeds up as soon as throttling is turned off', async () => {
    const { fetch, engine } = setup(slow, () => new Response(new Uint8Array(20_000)))
    const response = await fetch('/api')
    setTimeout(() => engine.set({}), 120)
    expect(await elapsed(() => response.arrayBuffer())).toBeLessThan(800)
  })
})

describe('removing', () => {
  it('restores fetch', () => {
    const { win, native, stop } = setup({ preset: 'offline' })
    expect(win.fetch).not.toBe(native)
    stop()
    expect(win.fetch).toBe(native)
  })

  it('leaves a later patch in place and passes through', async () => {
    const { win, stop, calls } = setup({ preset: 'offline' })
    const ours = win.fetch
    const later = ((...args: Parameters<typeof fetch>) => ours(...args)) as typeof fetch
    win.fetch = later
    stop()
    expect(win.fetch).toBe(later)
    expect(await (await win.fetch('/api')).text()).toBe('real')
    expect(calls).toHaveLength(1)
  })

  it('works when an earlier patch is removed first', async () => {
    const page = createFetch(() => new Response('real'))
    const earlier = ((...args: Parameters<typeof fetch>) => page.native(...args)) as typeof fetch
    page.win.fetch = earlier
    const stop = patchFetch(page.win, createEngine(rule({ action: 'block' })))
    const ours = page.win.fetch
    if (page.win.fetch === earlier) page.win.fetch = page.native as typeof fetch
    expect(page.win.fetch).toBe(ours)
    await expect(page.win.fetch('/api')).rejects.toThrow('Failed to fetch')
    stop()
    expect(await (await page.win.fetch('/api')).text()).toBe('real')
  })

  it('does nothing where fetch is missing', () => {
    const { win } = createFetch(() => new Response())
    delete (win as { fetch?: unknown }).fetch
    expect(() => patchFetch(win, createEngine())()).not.toThrow()
  })
})
