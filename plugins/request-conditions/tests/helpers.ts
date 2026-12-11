import { decide } from '../src/decide'
import type { Engine, Win } from '../src/engine'
import { createPacer } from '../src/pace'
import { affectsRequests, cleanSettings, presetThrottle, throttleOf } from '../src/settings'
import type { ConditionSettings } from '../src/settings'

type Input = Partial<Omit<ConditionSettings, 'rules' | 'custom'>> & {
  rules?: object[]
  custom?: object
}

export function createEngine(input: Input = {}) {
  let settings = cleanSettings(input)
  const log: string[] = []
  const pacer = createPacer(() => throttleOf(settings).download)
  const engine: Engine & { set(next: Input): void; lines: string[] } = {
    lines: log,
    set: (next) => (settings = cleanSettings(next)),
    active: () => affectsRequests(settings),
    plan: (request) => decide(settings, request, () => 0),
    pacer: ({ preset }) => (preset ? createPacer(() => presetThrottle(preset).download) : pacer),
    log: {
      begin(type, request) {
        log.push(`${type} ${request.method} ${request.url}`)
        return {
          reply: (reply) => log.push(`reply ${reply.status}`),
          fail: (error, canceled) => log.push(`fail ${error}${canceled ? ' canceled' : ''}`),
        }
      },
    },
  }
  return engine
}

export class FakeProgressEvent extends Event {
  lengthComputable: boolean
  loaded: number
  total: number
  constructor(type: string, init: ProgressEventInit = {}) {
    super(type)
    this.lengthComputable = !!init.lengthComputable
    this.loaded = init.loaded ?? 0
    this.total = init.total ?? 0
  }
}

type Listener = (event: Event) => void

class Target {
  private listeners: [string, Listener][] = []

  addEventListener(type: string, listener: Listener) {
    this.listeners.push([type, listener])
  }

  dispatchEvent(event: Event) {
    let stopped = false
    event.stopImmediatePropagation = () => (stopped = true)
    const own = (this as unknown as Record<string, Listener | null>)[`on${event.type}`]
    const listeners = this.listeners.filter(([type]) => type === event.type)
    for (const [, listener] of listeners) if (!stopped) listener.call(this, event)
    if (!stopped) own?.call(this, event)
    return true
  }
}

/** A network-less XMLHttpRequest whose response the test delivers with `respond`. */
export function createXhr() {
  const sent: FakeXhr[] = []

  class FakeXhr extends Target {
    upload = new Target()
    timeout = 0
    responseType = ''
    native = { state: 0, status: 0, text: '', headers: '', sent: false }

    get readyState() {
      return this.native.state
    }
    get status() {
      return this.native.status
    }
    get statusText() {
      return ''
    }
    get responseURL() {
      return this.native.status ? 'https://app.test/final' : ''
    }
    get responseText() {
      return this.native.text
    }
    get responseXML() {
      return null
    }
    get response() {
      if (this.responseType !== 'json') return this.native.text
      return this.native.state === 4 ? JSON.parse(this.native.text) : null
    }
    getResponseHeader(name: string) {
      return this.native.state >= 2 && name === 'x-real' ? 'yes' : null
    }
    getAllResponseHeaders() {
      return this.native.state >= 2 ? 'x-real: yes\r\n' : ''
    }
    open(method: string, url: string, _async?: boolean) {
      if (method === 'BAD METHOD') throw new SyntaxError(url)
      this.native = { state: 1, status: 0, text: '', headers: '', sent: false }
      this.fire('readystatechange')
    }
    send(_body?: unknown) {
      if (this.native.state !== 1 || this.native.sent) throw new Error('InvalidStateError')
      this.native.sent = true
      sent.push(this)
      this.fire('loadstart')
    }
    abort() {
      const { state } = this.native
      if ((state === 1 && this.native.sent) || state === 2 || state === 3) {
        this.native = { state: 4, status: 0, text: '', headers: '', sent: false }
        this.fire('readystatechange')
        this.fire('abort')
        this.fire('loadend')
      }
      if (this.native.state === 4) {
        this.native = { state: 0, status: 0, text: '', headers: '', sent: false }
      }
    }
    fire(type: string, loaded = 0) {
      this.dispatchEvent(
        type === 'readystatechange' ? new Event(type) : new FakeProgressEvent(type, { loaded }),
      )
    }
    respond(text: string) {
      this.native.state = 2
      this.native.status = 200
      this.fire('readystatechange')
      this.native.state = 3
      this.native.text = text
      this.fire('readystatechange')
      this.fire('progress', text.length)
      this.native.state = 4
      this.fire('readystatechange')
      this.fire('load', text.length)
      this.fire('loadend', text.length)
    }
    failWith(type: 'error' | 'timeout') {
      this.native.state = 4
      this.fire('readystatechange')
      this.fire(type)
      this.fire('loadend')
    }
  }

  const win = {
    XMLHttpRequest: FakeXhr,
    Event,
    ProgressEvent: FakeProgressEvent,
    location: { href: 'https://app.test/page', origin: 'https://app.test' },
  } as unknown as Win

  return { win, FakeXhr, sent }
}

export function createFetch(respond: (request: Request) => Response | Promise<Response>) {
  const calls: Request[] = []
  const native = function fetch(input: RequestInfo | URL, init?: RequestInit) {
    const request = new Request(typeof input === 'string' ? new URL(input, base) : input, init)
    calls.push(request)
    return Promise.resolve(respond(request))
  }
  const base = 'https://app.test/page'
  const win = {
    fetch: native,
    Request,
    Response,
    ReadableStream,
    TypeError,
    location: { href: base, origin: 'https://app.test' },
  } as unknown as Win
  return { win, native, calls }
}
