import { disguise } from '@hinano/agent'
import { bodySize } from './decide'
import type { Plan } from './decide'
import { absoluteUrl, isBodyless } from './engine'
import type { Engine, Win } from './engine'
import { wait } from './pace'
import { emptyView, invalidState, isText, replyView, shadow } from './xhr-view'
import type { View } from './xhr-view'

interface Call {
  method: string
  url: string
  async: boolean
  job?: Job
}

interface Job {
  /** The real request was never sent, so it cannot reject a second `send()` itself. */
  fake: boolean
  /** Receives the request's events before the page does. */
  hear?(event: Event): void
  abort(lower: () => void): void
  dispose(): void
}

type Outcome = 'error' | 'abort' | 'timeout'

const HELD = ['readystatechange', 'progress', 'load', 'error', 'timeout', 'abort', 'loadend']

function makeEvent(win: Win, type: string, loaded: number, total: number): Event {
  return type === 'readystatechange'
    ? new win.Event(type)
    : new win.ProgressEvent(type, { lengthComputable: total > 0, loaded, total })
}

/** Answers a request that is never sent: blocked, failed or mocked. */
function fakeJob(
  win: Win,
  xhr: XMLHttpRequest,
  call: Call,
  plan: Plan,
  engine: Engine,
  body: unknown,
): Job & { start(): void } {
  const sent = bodySize(body)
  const request = { url: call.url, method: call.method, size: sent }
  const entry = engine.log.begin('XHR', request, plan)
  const hasBody =
    body !== null && body !== undefined && call.method !== 'GET' && call.method !== 'HEAD'
  let state = 1
  let disposed = false
  let settled = false
  let uploaded = !hasBody
  let timeout: ReturnType<typeof setTimeout> | undefined
  const empty = emptyView(xhr, () => state)
  let unshadow = shadow(xhr, empty)

  const show = (view: View) => {
    unshadow()
    unshadow = shadow(xhr, view)
  }

  // Returns false once the page has aborted or reopened the request from a handler.
  const emit = (type: string, loaded = 0, total = loaded, on: EventTarget = xhr) => {
    const before = settled
    on.dispatchEvent(makeEvent(win, type, loaded, total))
    return !disposed && settled === before
  }

  const fail = (type: Outcome, error: string): boolean => {
    settled = true
    clearTimeout(timeout)
    entry.fail(error, type === 'abort')
    state = 4
    show(empty)
    if (!emit('readystatechange')) return false
    if (!uploaded) {
      uploaded = true
      if (!emit(type, 0, 0, xhr.upload) || !emit('loadend', 0, 0, xhr.upload)) return false
    }
    return emit(type) && emit('loadend')
  }

  const stopped = () => disposed || settled

  const run = async () => {
    await wait(Math.max(1, plan.hold))
    if (stopped()) return
    if (!plan.reply) {
      fail('error', plan.error!)
      return
    }
    const reply = isBodyless(call.method, plan.reply.status)
      ? { ...plan.reply, body: '' }
      : plan.reply
    const size = new Blob([reply.body]).size
    if (!uploaded) {
      if (!emit('progress', sent, sent, xhr.upload)) return
      uploaded = true
      if (!emit('load', sent, sent, xhr.upload) || !emit('loadend', sent, sent, xhr.upload)) return
    }
    state = 2
    show(replyView(xhr, call.url, reply, () => state))
    if (!emit('readystatechange')) return
    if (size) {
      await engine.pacer(plan).take(size)
      if (stopped()) return
      state = 3
      if (!emit('readystatechange') || !emit('progress', size)) return
    }
    state = 4
    settled = true
    clearTimeout(timeout)
    entry.reply(reply)
    if (emit('readystatechange') && emit('load', size)) emit('loadend', size)
  }

  return {
    fake: true,
    start() {
      if (!emit('loadstart')) return
      if (hasBody && !emit('loadstart', 0, sent, xhr.upload)) return
      if (xhr.timeout > 0) {
        timeout = setTimeout(() => {
          if (!stopped()) fail('timeout', 'net::ERR_TIMED_OUT')
        }, xhr.timeout)
      }
      void run()
    },
    abort() {
      if (!settled && !fail('abort', 'net::ERR_ABORTED')) return
      if (disposed) return
      state = 0
      show(empty)
    },
    dispose() {
      if (disposed) return
      disposed = true
      if (!settled) entry.fail('net::ERR_ABORTED', true)
      clearTimeout(timeout)
      unshadow()
    },
  }
}

interface HeldEvent {
  type: string
  state: number
  loaded: number
  total: number
  chars: number
}

/** Holds back the events of a real request so the response arrives later and slower. */
function gateJob(win: Win, xhr: XMLHttpRequest, plan: Plan, engine: Engine): Job {
  const proto = win.XMLHttpRequest.prototype
  const { getResponseHeader, getAllResponseHeaders } = proto
  const native = <K extends keyof XMLHttpRequest>(key: K) =>
    Reflect.get(proto, key, xhr) as XMLHttpRequest[K]
  const until = Date.now() + plan.hold
  const pacer = engine.pacer(plan)
  const ours = new WeakSet<Event>()
  let queue: HeldEvent[] = []
  let running = false
  let disposed = false
  let failed = false
  let state = 1
  let chars = 0
  let received = 0

  let unshadow = shadow(xhr, {
    get readyState() {
      return state
    },
    get status() {
      return state < 2 ? 0 : native('status')
    },
    get statusText() {
      return state < 2 ? '' : native('statusText')
    },
    get responseURL() {
      return state < 2 ? '' : native('responseURL')
    },
    get response() {
      if (state === 4) return native('response')
      return isText(xhr) ? native('responseText').slice(0, chars) : null
    },
    get responseText() {
      const text = native('responseText')
      return state === 4 ? text : text.slice(0, chars)
    },
    get responseXML() {
      return state === 4 ? native('responseXML') : null
    },
    getResponseHeader: (name) => (state < 2 ? null : getResponseHeader.call(xhr, name)),
    getAllResponseHeaders: () => (state < 2 ? '' : getAllResponseHeaders.call(xhr)),
  })

  const stopped = () => disposed || failed

  const emit = (type: string, loaded = 0, total = 0) => {
    const event = makeEvent(win, type, loaded, total)
    ours.add(event)
    xhr.dispatchEvent(event)
    return !stopped()
  }

  const release = async (item: HeldEvent): Promise<boolean> => {
    const start = received
    const shown = chars
    while (received < item.loaded && pacer.limited()) {
      const piece = Math.min(item.loaded - received, pacer.piece())
      await pacer.take(piece)
      if (stopped()) return false
      received += piece
      if (received < item.loaded && state === 3) {
        const ratio = (received - start) / (item.loaded - start)
        chars = shown + Math.floor((item.chars - shown) * ratio)
        if (!emit('progress', received, item.total)) return false
      }
    }
    state = Math.max(state, item.state)
    if (item.type === 'progress') {
      received = Math.max(received, item.loaded)
      chars = item.chars
    }
    return emit(item.type, item.loaded, item.total)
  }

  const run = async () => {
    if (running) return
    running = true
    await wait(until - Date.now())
    while (queue.length && !stopped()) {
      const item = queue.shift()!
      if ((await release(item)) && item.type === 'loadend') dispose()
    }
    running = false
  }

  const fail = (type: Outcome) => {
    failed = true
    queue = []
    clearTimeout(timer)
    state = 4
    unshadow()
    unshadow = shadow(
      xhr,
      emptyView(xhr, () => state),
    )
    for (const name of ['readystatechange', type, 'loadend']) {
      if (!disposed) emit(name)
    }
  }

  const hear = (event: Event) => {
    if (disposed || ours.has(event)) return
    event.stopImmediatePropagation()
    if (failed) return
    if (event.type === 'abort' || event.type === 'timeout') {
      fail(event.type)
      return
    }
    const { loaded = 0, total = 0 } = event as ProgressEvent
    queue.push({
      type: event.type,
      state: native('readyState'),
      loaded,
      total,
      chars: isText(xhr) ? native('responseText').length : 0,
    })
    void run()
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    clearTimeout(timer)
    unshadow()
  }

  const timer =
    xhr.timeout > 0
      ? setTimeout(() => {
          if (!stopped() && native('readyState') === 4) fail('timeout')
        }, xhr.timeout)
      : undefined

  return {
    fake: false,
    hear,
    abort(lower) {
      if (!stopped() && native('readyState') < 4) {
        dispose()
        lower()
        return
      }
      lower()
      if (state === 4 && !stopped()) {
        unshadow()
        return
      }
      if (!stopped()) fail('abort')
      dispose()
    },
    dispose,
  }
}

/**
 * Applies the conditions to asynchronous `XMLHttpRequest`s.
 *
 * Events can only be held back by the listener that was added first, so responses are slowed
 * down for requests whose `XMLHttpRequest` was created while conditions are active. The
 * constructor is wrapped in a proxy to add it.
 *
 * @returns A function that removes the wrappers. Wrappers that something else has wrapped
 * since stay underneath and pass every call through.
 */
export function patchXhr(target: Win, engine: Engine): () => void {
  const Xhr = target.XMLHttpRequest
  if (typeof Xhr !== 'function') return () => undefined

  const proto = Xhr.prototype
  const { open, send, abort } = proto
  const calls = new WeakMap<XMLHttpRequest, Call>()
  const watched = new WeakSet<XMLHttpRequest>()
  let live = true

  const relay = function (this: XMLHttpRequest, event: Event) {
    calls.get(this)?.job?.hear?.(event)
  }

  const Watched = new Proxy(Xhr, {
    construct(ctor, args, newTarget) {
      const xhr: XMLHttpRequest = Reflect.construct(ctor, args, newTarget)
      if (live && engine.active()) {
        watched.add(xhr)
        for (const type of HELD) xhr.addEventListener(type, relay)
      }
      return xhr
    },
  })

  const wrappedOpen = function (
    this: XMLHttpRequest,
    ...args: [method: string, url: string | URL, async?: boolean]
  ) {
    calls.get(this)?.job?.dispose()
    calls.delete(this)
    if (live) {
      try {
        calls.set(this, {
          method: String(args[0]).toUpperCase(),
          url: absoluteUrl(target, String(args[1])),
          async: args.length < 3 || !!args[2],
        })
      } catch {}
    }
    return (open as (...args: unknown[]) => void).apply(this, args)
  }

  const wrappedSend = function (this: XMLHttpRequest, ...args: Parameters<typeof send>) {
    const call = calls.get(this)
    if (call?.job?.fake) throw invalidState("The object's state must be OPENED.")
    if (!live || !call?.async || this.readyState !== 1 || call.job || !engine.active()) {
      return send.apply(this, args)
    }

    const { url, method } = call
    const body = args[0]
    const plan = engine.plan({ url, method, size: bodySize(body) })
    if (!plan) return send.apply(this, args)

    if (plan.error || plan.reply) {
      const job = fakeJob(target, this, call, plan, engine, body)
      call.job = job
      return job.start()
    }
    if (!watched.has(this)) return send.apply(this, args)

    const job = gateJob(target, this, plan, engine)
    call.job = job
    try {
      return send.apply(this, args)
    } catch (error) {
      job.dispose()
      throw error
    }
  }

  const wrappedAbort = function (this: XMLHttpRequest) {
    const lower = () => abort.call(this)
    const job = calls.get(this)?.job
    return job ? job.abort(lower) : lower()
  }

  proto.open = disguise(wrappedOpen, open) as typeof open
  proto.send = disguise(wrappedSend, send)
  proto.abort = disguise(wrappedAbort, abort)
  target.XMLHttpRequest = Watched

  return () => {
    live = false
    if (target.XMLHttpRequest === Watched) target.XMLHttpRequest = Xhr
    if (proto.open === (wrappedOpen as unknown)) proto.open = open
    if (proto.send === wrappedSend) proto.send = send
    if (proto.abort === wrappedAbort) proto.abort = abort
  }
}
