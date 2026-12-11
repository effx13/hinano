import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { EventName, ProtocolEvents, Session } from '@hinano/protocol'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { networkDomain } from '../src/agent'

let agent: Agent | undefined

afterEach(() => {
  agent?.dispose()
  agent = undefined
})

class FakeXhr extends EventTarget {
  readyState = 0
  status = 0
  statusText = ''
  responseType: XMLHttpRequestResponseType = ''
  responseText = ''
  responseURL = ''
  response: unknown = ''
  sent: unknown
  headers: Record<string, string> = {}

  open(_method: string, url: string) {
    this.responseURL = url
    this.readyState = 1
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send(body?: unknown) {
    this.sent = body
  }
  getAllResponseHeaders() {
    return 'content-type: application/json\r\nx-test: 1\r\n'
  }
  getResponseHeader(name: string) {
    return name === 'content-length' ? '7' : null
  }
  respond(status: number, text: string) {
    this.readyState = 2
    this.status = status
    this.statusText = 'OK'
    this.dispatchEvent(new Event('readystatechange'))
    this.readyState = 4
    this.responseText = text
    this.dispatchEvent(new Event('load'))
    this.dispatchEvent(new Event('loadend'))
  }
}

class FakeSocket extends EventTarget {
  static OPEN = 1
  readyState = 0
  protocol = ''
  sent: unknown[] = []
  constructor(public url: string) {
    super()
  }
  send(data: unknown) {
    this.sent.push(data)
  }
}

function setup(overrides: Record<string, unknown> = {}) {
  const fetchStub = vi.fn<(input: unknown, init?: unknown) => Promise<Response>>(
    async (_input: unknown, _init?: unknown) =>
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  const beacon = vi.fn<() => boolean>(() => true)
  const target = {
    fetch: fetchStub,
    XMLHttpRequest: FakeXhr,
    WebSocket: FakeSocket,
    navigator: { sendBeacon: beacon },
    performance: { timeOrigin: performance.timeOrigin, getEntriesByType: () => [] },
    location: { href: 'http://localhost/page' },
    document,
    history: { pushState() {} },
    addEventListener() {},
    removeEventListener() {},
    ...overrides,
  } as unknown as typeof globalThis

  agent = createAgent({ target, domains: [networkDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  const session = createSession(client)
  return { target, session, fetchStub, beacon }
}

function collect(session: Session) {
  const events: Array<{ method: EventName; params: unknown }> = []
  const names: EventName[] = [
    'Network.requestWillBeSent',
    'Network.responseReceived',
    'Network.loadingFinished',
    'Network.loadingFailed',
    'Network.webSocketFrameSent',
    'Network.webSocketFrameReceived',
    'Network.webSocketClosed',
  ]
  names.forEach((method) => session.on(method, (params) => events.push({ method, params })))
  const of = <E extends EventName>(method: E) =>
    events
      .filter((event) => event.method === method)
      .map((event) => event.params as ProtocolEvents[E])
  return { events, of }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('network agent', () => {
  it('captures fetch requests made before the panel enables the domain', async () => {
    const { target, session, fetchStub } = setup()
    const response = await target.fetch('/api?x=1', {
      method: 'post',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
    })

    expect(fetchStub).toHaveBeenCalledTimes(1)
    expect(await response.json()).toEqual({ ok: true })
    await settle()

    const { of } = collect(session)
    await session.send('Network.enable', {})
    await settle()

    const [sent] = of('Network.requestWillBeSent')
    expect(sent?.request).toMatchObject({
      url: 'http://localhost/api?x=1',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      postData: '{"a":1}',
    })
    expect(sent?.type).toBe('Fetch')
    expect(of('Network.responseReceived')[0]?.response).toMatchObject({
      status: 200,
      mimeType: 'application/json',
    })
    expect(of('Network.loadingFinished')).toHaveLength(1)

    const body = await session.send('Network.getResponseBody', { requestId: sent!.requestId })
    expect(body).toEqual({ body: '{"ok":true}', base64Encoded: false })
  })

  it('passes the original arguments and this through to fetch', async () => {
    const { target, fetchStub } = setup()
    const init = { method: 'GET' }
    await target.fetch('/x', init)
    expect(fetchStub.mock.calls[0]).toEqual(['/x', init])
    expect(fetchStub.mock.contexts[0]).toBe(target)
  })

  it('reports rejected and aborted fetches as failed', async () => {
    const error = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const { target, session } = setup({
      fetch: vi.fn<() => Promise<Response>>(async () => Promise.reject(error)),
    })
    await session.send('Network.enable', {})
    const { of } = collect(session)

    await expect(target.fetch('/slow')).rejects.toBe(error)
    await settle()
    expect(of('Network.loadingFailed')[0]).toMatchObject({
      errorText: 'net::ERR_ABORTED',
      canceled: true,
    })
  })

  it('caps response bodies and marks them truncated', async () => {
    const big = 'x'.repeat(1024 * 1024 + 10)
    const { target, session } = setup({
      fetch: vi.fn<() => Promise<Response>>(
        async () => new Response(big, { headers: { 'content-type': 'text/plain' } }),
      ),
    })
    await session.send('Network.enable', {})
    const { of } = collect(session)

    const response = await target.fetch('/big')
    expect((await response.text()).length).toBe(big.length)
    await settle()

    const id = of('Network.requestWillBeSent')[0]!.requestId
    const body = await session.send('Network.getResponseBody', { requestId: id })
    expect(body.body.length).toBe(1024 * 1024)
    expect(body.truncated).toBe(true)
  })

  it('stores binary bodies as base64', async () => {
    const { target, session } = setup({
      fetch: vi.fn<() => Promise<Response>>(
        async () =>
          new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
      ),
    })
    await session.send('Network.enable', {})
    const { of } = collect(session)
    await target.fetch('/a.png')
    await settle()

    const id = of('Network.requestWillBeSent')[0]!.requestId
    expect(await session.send('Network.getResponseBody', { requestId: id })).toEqual({
      body: 'AQID',
      base64Encoded: true,
    })
  })

  it('captures XMLHttpRequest with headers, body and response', async () => {
    const { target, session } = setup()
    await session.send('Network.enable', {})
    const { of } = collect(session)

    const xhr = new target.XMLHttpRequest() as unknown as FakeXhr
    xhr.open('PUT', '/items/1')
    xhr.setRequestHeader('X-Token', 'abc')
    xhr.send('name=a&b=2')
    expect(xhr.sent).toBe('name=a&b=2')
    expect(xhr.headers).toEqual({ 'X-Token': 'abc' })
    xhr.respond(200, '{"id":1}')
    await settle()

    const sent = of('Network.requestWillBeSent')[0]!
    expect(sent.type).toBe('XHR')
    expect(sent.request).toMatchObject({
      method: 'PUT',
      url: 'http://localhost/items/1',
      headers: { 'x-token': 'abc' },
      postData: 'name=a&b=2',
    })
    expect(of('Network.responseReceived')[0]?.response.headers).toEqual({
      'content-type': 'application/json',
      'x-test': '1',
    })
    const body = await session.send('Network.getResponseBody', { requestId: sent.requestId })
    expect(body.body).toBe('{"id":1}')
  })

  it('records beacons and websocket frames', async () => {
    const { target, session, beacon } = setup()
    await session.send('Network.enable', {})
    const { of } = collect(session)

    expect(target.navigator.sendBeacon('/log', 'hello')).toBe(true)
    expect(beacon).toHaveBeenCalledWith('/log', 'hello')

    const socket = new target.WebSocket('ws://localhost/socket') as unknown as FakeSocket
    expect(socket).toBeInstanceOf(FakeSocket)
    socket.dispatchEvent(new Event('open'))
    socket.readyState = 1
    socket.send('ping')
    socket.dispatchEvent(new MessageEvent('message', { data: 'pong' }))
    socket.dispatchEvent(new CloseEvent('close', { code: 1000 }))
    await settle()

    const types = of('Network.requestWillBeSent').map((event) => event.type)
    expect(types).toEqual(['Beacon', 'WebSocket'])
    expect(of('Network.webSocketFrameSent')[0]?.response.payloadData).toBe('ping')
    expect(of('Network.webSocketFrameReceived')[0]?.response.payloadData).toBe('pong')
    expect(of('Network.webSocketClosed')[0]?.code).toBe(1000)
  })

  it('clears the log and restores the original APIs on dispose', async () => {
    const { target, session, fetchStub } = setup()
    await target.fetch('/a')
    await session.send('Network.clearLog', {})
    const { of } = collect(session)
    await session.send('Network.enable', {})
    await settle()
    expect(of('Network.requestWillBeSent')).toHaveLength(0)

    agent!.dispose()
    agent = undefined
    expect(target.fetch).toBe(fetchStub)
    expect(FakeXhr.prototype.send.name).toBe('send')
  })

  it('keeps the last 500 requests and releases evicted bodies', async () => {
    const { target, session } = setup()
    for (let index = 0; index < 501; index++) await target.fetch(`/item/${index}`)
    await settle()

    const { of } = collect(session)
    await session.send('Network.enable', {})
    await settle()

    const sent = of('Network.requestWillBeSent')
    expect(sent).toHaveLength(500)
    expect(sent[0]?.request.url).toBe('http://localhost/item/1')
    await expect(session.send('Network.getResponseBody', { requestId: 'n1' })).rejects.toThrow(
      'No resource with given identifier',
    )
  })

  it('reads and writes cookies', async () => {
    const { session } = setup()
    await session.send('Network.setCookie', { name: 'flavor', value: 'choco chip' })
    const { cookies } = await session.send('Network.getCookies', {})
    expect(cookies).toContainEqual({ name: 'flavor', value: 'choco chip' })
    await session.send('Network.deleteCookies', { name: 'flavor' })
    const after = await session.send('Network.getCookies', {})
    expect(after.cookies.find((cookie) => cookie.name === 'flavor')).toBeUndefined()
  })

  it('restores what it patched, but keeps wrappers installed later', async () => {
    const proto = FakeXhr.prototype
    const { open, send, setRequestHeader } = proto
    const { target, session, fetchStub } = setup()
    const { of } = collect(session)
    await session.send('Network.enable', {})

    const ours = proto.send
    const later = vi.fn<(body?: unknown) => void>(function (this: FakeXhr, body) {
      ours.call(this, body)
    })
    proto.send = later
    agent!.dispose()
    agent = undefined

    expect(proto.open).toBe(open)
    expect(proto.setRequestHeader).toBe(setRequestHeader)
    expect(proto.send).toBe(later)
    expect(target.fetch).toBe(fetchStub)
    expect(Object.keys(target.history)).toEqual(['pushState'])

    const count = of('Network.requestWillBeSent').length
    const xhr = new target.XMLHttpRequest() as unknown as FakeXhr
    xhr.open('GET', '/after')
    xhr.send('body')
    await settle()
    expect(later).toHaveBeenCalledOnce()
    expect(xhr.sent).toBe('body')
    expect(of('Network.requestWillBeSent')).toHaveLength(count)
    proto.send = send
  })

  it('shows the headers fetch sends when both a Request and init have some', async () => {
    const { target, session } = setup()
    const { of } = collect(session)
    await session.send('Network.enable', {})
    const request = new Request('http://localhost/a', { headers: { 'x-a': '1' } })
    await target.fetch(request, { headers: { 'x-b': '2' } })
    await settle()
    expect(of('Network.requestWillBeSent')[0]!.request.headers).toEqual({ 'x-b': '2' })
  })

  it('reports requests aborted with any reason as canceled', async () => {
    const controller = new AbortController()
    const { target, session } = setup({
      fetch: () => Promise.reject(controller.signal.reason),
    })
    const { of } = collect(session)
    await session.send('Network.enable', {})
    controller.abort(new Error('stale'))
    await expect(target.fetch('/a', { signal: controller.signal })).rejects.toThrow('stale')
    await settle()
    expect(of('Network.loadingFailed')[0]).toMatchObject({
      errorText: 'net::ERR_ABORTED',
      canceled: true,
    })
  })
})
