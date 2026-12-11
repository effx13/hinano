// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { patchXhr } from '../src/xhr'
import { createEngine, createXhr } from './helpers'

const rule = (extra: object) => ({ rules: [{ pattern: '/api', ...extra }] })
const EVENTS = [
  'readystatechange',
  'loadstart',
  'progress',
  'load',
  'error',
  'abort',
  'timeout',
  'loadend',
]

function setup(settings: object) {
  const page = createXhr()
  const proto = page.FakeXhr.prototype
  const originals = { open: proto.open, send: proto.send, abort: proto.abort }
  const engine = createEngine(settings)
  const stop = patchXhr(page.win, engine)

  const create = (method = 'GET', url = '/api', async = true) => {
    const xhr = new page.win.XMLHttpRequest() as unknown as InstanceType<typeof page.FakeXhr>
    xhr.open(method, url, async)
    const log: string[] = []
    for (const type of EVENTS) {
      xhr.addEventListener(type, () =>
        log.push(type === 'readystatechange' ? `state ${xhr.readyState}` : type),
      )
      xhr.upload.addEventListener(type, () => log.push(`upload ${type}`))
    }
    return { xhr, log }
  }
  return { ...page, proto, originals, engine, stop, create }
}

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

afterEach(() => void vi.useRealTimers())

describe('passing through', () => {
  it('sends requests untouched without conditions', () => {
    const { create, sent } = setup({})
    const { xhr, log } = create()
    xhr.send()
    xhr.respond('real')
    expect(sent).toEqual([xhr])
    expect(Object.keys(xhr)).not.toContain('status')
    expect(xhr.status).toBe(200)
    expect(log).toEqual([
      'loadstart',
      'state 2',
      'state 3',
      'progress',
      'state 4',
      'load',
      'loadend',
    ])
  })

  it('never touches synchronous requests', () => {
    const { create, sent } = setup({ preset: 'offline' })
    create('GET', '/api', false).xhr.send()
    expect(sent).toHaveLength(1)
  })

  it('lets the browser throw on invalid calls', () => {
    const { win } = setup(rule({ action: 'block' }))
    const xhr = new win.XMLHttpRequest()
    expect(() => xhr.open('BAD METHOD', '/api')).toThrow(SyntaxError)
    expect(() => xhr.send()).toThrow('InvalidStateError')
  })

  it('keeps the number of arguments given to open', () => {
    const { FakeXhr, win } = createXhr()
    const open = vi.fn<() => void>()
    FakeXhr.prototype.open = open
    patchXhr(win, createEngine())
    new win.XMLHttpRequest().open('GET', '/api')
    expect(open.mock.calls[0]).toEqual(['GET', '/api'])
  })
})

describe('blocking and mocking', () => {
  it('fails like a network error', async () => {
    vi.useFakeTimers()
    const { create, sent, engine } = setup(rule({ action: 'block' }))
    const { xhr, log } = create()
    const onerror = vi.fn<() => void>()
    Object.assign(xhr, { onerror })
    xhr.send()
    expect(log).toEqual(['loadstart'])
    await advance(5)
    expect(log).toEqual(['loadstart', 'state 4', 'error', 'loadend'])
    expect(onerror).toHaveBeenCalledOnce()
    expect([xhr.status, xhr.responseText, xhr.getAllResponseHeaders()]).toEqual([0, '', ''])
    expect(sent).toHaveLength(0)
    expect(engine.lines.slice(-1)[0]).toBe('fail net::ERR_BLOCKED_BY_CLIENT')
  })

  it('mocks with the event order of a real request', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'mock', status: 201, body: '{"a":1}' }))
    const { xhr, log } = create('POST')
    xhr.send('body')
    await advance(5)
    expect(log).toEqual([
      'loadstart',
      'upload loadstart',
      'upload progress',
      'upload load',
      'upload loadend',
      'state 2',
      'state 3',
      'progress',
      'state 4',
      'load',
      'loadend',
    ])
    expect(xhr.status).toBe(201)
    expect(xhr.responseURL).toBe('https://app.test/api')
    expect(xhr.responseText).toBe('{"a":1}')
    expect(xhr.getResponseHeader('Content-Type')).toBe('application/json')
    expect(xhr.getResponseHeader('x-other')).toBeNull()
    expect(xhr.getAllResponseHeaders()).toBe('content-type: application/json\r\n')
  })

  it('skips the loading state for empty bodies', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'fail', status: 404 }))
    const { xhr, log } = create()
    xhr.send()
    await advance(5)
    expect(log).toEqual(['loadstart', 'state 2', 'state 4', 'load', 'loadend'])
    expect([xhr.status, xhr.response]).toEqual([404, ''])
  })

  it.each([
    ['json', { a: 1 }],
    ['text', '{"a":1}'],
    ['', '{"a":1}'],
  ])('answers responseType %j', async (type, expected) => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'mock', body: '{"a":1}' }))
    const { xhr } = create()
    xhr.responseType = type
    xhr.send()
    expect(xhr.response).toBe(type === 'json' ? null : '')
    await advance(5)
    expect(xhr.response).toEqual(expected)
    expect(xhr.response).toBe(xhr.response)
  })

  it('answers binary types and broken JSON', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'mock', body: 'hi', contentType: 'text/plain' }))
    const load = async (type: string) => {
      const { xhr } = create()
      xhr.responseType = type
      xhr.send()
      await advance(5)
      return xhr.response as unknown
    }
    expect(new TextDecoder().decode((await load('arraybuffer')) as ArrayBuffer)).toBe('hi')
    const { xhr } = create()
    xhr.responseType = 'json'
    xhr.send()
    expect(() => xhr.responseText).toThrow(/responseText/)
    const blob = (await load('blob')) as Blob
    expect([blob.type, await blob.text()]).toEqual(['text/plain', 'hi'])
    expect(await load('json')).toBeNull()
  })

  it('times out while waiting', async () => {
    vi.useFakeTimers()
    const { create } = setup({
      ...rule({ action: 'mock' }),
      preset: 'custom',
      custom: { latency: 500 },
    })
    const { xhr, log } = create()
    xhr.timeout = 100
    xhr.send()
    await advance(1000)
    expect(log).toEqual(['loadstart', 'state 4', 'timeout', 'loadend'])
    expect(xhr.status).toBe(0)
  })

  it('aborts while waiting', async () => {
    vi.useFakeTimers()
    const { create, engine } = setup({
      ...rule({ action: 'mock' }),
      preset: 'custom',
      custom: { latency: 500 },
    })
    const { xhr, log } = create('PUT')
    xhr.send('x')
    xhr.abort()
    await advance(1000)
    expect(log).toEqual([
      'loadstart',
      'upload loadstart',
      'state 4',
      'upload abort',
      'upload loadend',
      'abort',
      'loadend',
    ])
    expect(xhr.readyState).toBe(0)
    expect(engine.lines.slice(-1)[0]).toBe('fail net::ERR_ABORTED canceled')
    xhr.abort()
    expect(log).toHaveLength(7)
  })

  it('rejects a second send and allows a new open', async () => {
    vi.useFakeTimers()
    const { create, engine, sent } = setup(rule({ action: 'block' }))
    const { xhr, log } = create()
    xhr.send()
    expect(() => xhr.send()).toThrow('OPENED')
    engine.set({})
    xhr.open('GET', '/api')
    xhr.send()
    await advance(5)
    xhr.respond('real')
    expect(sent).toHaveLength(1)
    expect(xhr.responseText).toBe('real')
    expect(log.filter((item) => item === 'error')).toEqual([])
  })

  it('stops when a handler reopens the request', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'mock', body: 'x' }))
    const { xhr, log } = create()
    let reopened = false
    xhr.addEventListener('readystatechange', () => {
      if (xhr.readyState !== 2 || reopened) return
      reopened = true
      xhr.open('GET', '/other')
    })
    xhr.send()
    await advance(50)
    expect(log).not.toContain('load')
    expect(xhr.readyState).toBe(1)
  })
})

describe('slowing down', () => {
  it('holds back events and state until the delay has passed', async () => {
    vi.useFakeTimers()
    const { create, sent } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.responseType = 'json'
    xhr.send()
    expect(sent).toEqual([xhr])
    xhr.respond('{"a":1}')
    expect(log).toEqual(['loadstart'])
    expect([xhr.readyState, xhr.status, xhr.response]).toEqual([1, 0, null])
    expect([xhr.getResponseHeader('x-real'), xhr.responseURL]).toEqual([null, ''])
    await advance(99)
    expect(log).toEqual(['loadstart'])
    await advance(2)
    expect(log).toEqual([
      'loadstart',
      'state 2',
      'state 3',
      'progress',
      'state 4',
      'load',
      'loadend',
    ])
    expect([xhr.status, xhr.response]).toEqual([200, { a: 1 }])
    expect(xhr.getResponseHeader('x-real')).toBe('yes')
    expect(Object.getOwnPropertyNames(xhr)).not.toContain('readyState')
  })

  it('passes a slower response through without extra delay', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.send()
    await advance(300)
    xhr.respond('late')
    await advance(0)
    expect(log.slice(-1)[0]).toBe('loadend')
  })

  it('paces the download with progress and partial text', async () => {
    vi.useFakeTimers()
    // 80 kbps is 10 bytes a millisecond.
    const { create } = setup({ preset: 'custom', custom: { download: 80 } })
    const { xhr } = create()
    const seen: number[] = []
    xhr.addEventListener('progress', (event) => {
      seen.push((event as ProgressEvent).loaded)
      expect(xhr.responseText.length).toBe((event as ProgressEvent).loaded)
    })
    xhr.send()
    xhr.respond('x'.repeat(3000))
    await advance(250)
    expect(seen).toEqual([1000, 2000])
    expect(xhr.readyState).toBe(3)
    await advance(100)
    expect(seen).toEqual([1000, 2000, 3000])
    expect(xhr.responseText).toHaveLength(3000)
  })

  it('delays errors too', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.send()
    xhr.failWith('error')
    await advance(150)
    expect(log).toEqual(['loadstart', 'state 4', 'error', 'loadend'])
  })

  it('reports a native timeout once, at once', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 1000 }))
    const { xhr, log } = create()
    xhr.send()
    xhr.failWith('timeout')
    expect(log).toEqual(['loadstart', 'state 4', 'timeout', 'loadend'])
    await advance(2000)
    expect(log).toHaveLength(4)
  })

  it('times out when the delay is longer than the timeout', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 1000 }))
    const { xhr, log } = create()
    xhr.timeout = 100
    xhr.send()
    xhr.respond('fast')
    await advance(2000)
    expect(log).toEqual(['loadstart', 'state 4', 'timeout', 'loadend'])
    expect([xhr.readyState, xhr.status, xhr.responseText]).toEqual([4, 0, ''])
    xhr.open('GET', '/other')
    expect(xhr.readyState).toBe(1)
  })

  it.each([
    ['in flight', false],
    ['already answered', true],
  ])('aborts a request that is %s', async (_, answered) => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 1000 }))
    const { xhr, log } = create()
    xhr.send()
    if (answered) xhr.respond('fast')
    await advance(10)
    xhr.abort()
    await advance(2000)
    expect(log).toEqual(['loadstart', 'state 4', 'abort', 'loadend'])
    expect([xhr.readyState, xhr.status, xhr.responseText]).toEqual([0, 0, ''])
  })

  it('fires no abort event when the response has already arrived', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.addEventListener('load', () => xhr.abort())
    xhr.send()
    xhr.respond('x')
    await advance(150)
    expect(log.slice(-3)).toEqual(['state 4', 'load', 'loadend'])
    expect([xhr.readyState, xhr.status]).toEqual([0, 0])
  })

  it('works again after the same request is reopened mid-delay', async () => {
    vi.useFakeTimers()
    const { create } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.send()
    xhr.respond('first')
    xhr.open('GET', '/api')
    xhr.send()
    xhr.respond('second')
    await advance(500)
    expect(log.filter((item) => item === 'load')).toHaveLength(1)
    expect(xhr.responseText).toBe('second')
  })

  it('lets listeners added by a wrapper below see the delayed events', async () => {
    vi.useFakeTimers()
    const page = createXhr()
    const seen: string[] = []
    const { send } = page.FakeXhr.prototype
    page.FakeXhr.prototype.send = function (body) {
      this.addEventListener('loadend', () => seen.push(`loadend ${this.status}`))
      send.call(this, body)
    }
    patchXhr(page.win, createEngine(rule({ action: 'delay', delay: 100 })))
    const xhr = new page.win.XMLHttpRequest() as unknown as InstanceType<typeof page.FakeXhr>
    xhr.open('GET', '/api')
    xhr.send()
    xhr.respond('x')
    expect(seen).toEqual([])
    await advance(150)
    expect(seen).toEqual(['loadend 200'])
  })
})

describe('the constructor', () => {
  it('keeps instanceof, subclasses and the prototype', () => {
    const { win, FakeXhr } = setup({ preset: 'offline' })
    class Sub extends win.XMLHttpRequest {}
    expect(new Sub()).toBeInstanceOf(Sub)
    expect(new Sub()).toBeInstanceOf(win.XMLHttpRequest)
    expect(new FakeXhr()).toBeInstanceOf(win.XMLHttpRequest)
    expect(win.XMLHttpRequest.prototype).toBe(FakeXhr.prototype)
  })

  it('does not slow down requests created before conditions were set', () => {
    const { create, engine } = setup({})
    const { xhr, log } = create()
    engine.set(rule({ action: 'delay', delay: 100 }))
    xhr.send()
    xhr.respond('x')
    expect(log.slice(-1)[0]).toBe('loadend')
  })
})

describe('removing', () => {
  it('restores the prototype', () => {
    const { proto, originals, stop, win, FakeXhr } = setup({ preset: 'offline' })
    expect(proto.send).not.toBe(originals.send)
    stop()
    expect({ open: proto.open, send: proto.send, abort: proto.abort }).toEqual(originals)
    expect(win.XMLHttpRequest).toBe(FakeXhr)
  })

  it('leaves later patches in place and passes through', () => {
    const { proto, stop, create, sent } = setup({ preset: 'offline' })
    const ours = proto.send
    const later = function (this: InstanceType<ReturnType<typeof createXhr>['FakeXhr']>) {
      ours.call(this)
    }
    proto.send = later
    stop()
    expect(proto.send).toBe(later)
    create().xhr.send()
    expect(sent).toHaveLength(1)
  })

  it('copes with an earlier patch that restores the original underneath first', () => {
    const { proto, originals, stop, create, sent } = setup({ preset: 'offline' })
    proto.open = originals.open
    proto.send = originals.send
    stop()
    expect({ open: proto.open, send: proto.send, abort: proto.abort }).toEqual(originals)
    create().xhr.send()
    expect(sent).toHaveLength(1)
  })

  it('finishes responses that are being held back', async () => {
    vi.useFakeTimers()
    const { stop, create } = setup(rule({ action: 'delay', delay: 100 }))
    const { xhr, log } = create()
    xhr.send()
    xhr.respond('x')
    stop()
    await advance(150)
    expect(log.slice(-1)[0]).toBe('loadend')
    expect(xhr.responseText).toBe('x')
  })
})
