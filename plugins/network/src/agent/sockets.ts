import type { WebSocketFrame } from '@hinano/protocol'
import { absoluteUrl, scriptInitiator } from './http'
import { now, truncatePayload } from './recorder'
import type { Recorder, RequestRecord } from './recorder'
import { replaceProperty } from '@hinano/agent'

type Win = typeof globalThis

function payload(data: unknown): WebSocketFrame {
  if (typeof data === 'string') return { opcode: 1, payloadData: truncatePayload(data) }
  const size =
    typeof Blob === 'function' && data instanceof Blob
      ? data.size
      : ((data as ArrayBufferLike | ArrayBufferView | undefined)?.byteLength ?? 0)
  return { opcode: 2, payloadData: `(binary, ${size} bytes)` }
}

function replaceConstructor<T extends object>(
  target: Win,
  name: 'WebSocket' | 'EventSource',
  onCreate: (instance: T, args: unknown[]) => void,
): (() => void) | undefined {
  const Original = target[name] as unknown as (new (...args: unknown[]) => T) | undefined
  if (typeof Original !== 'function') return undefined

  const Wrapped = new Proxy(Original, {
    construct(constructor, args, newTarget) {
      const instance = Reflect.construct(constructor, args, newTarget) as T
      try {
        onCreate(instance, args)
      } catch {}
      return instance
    },
  })

  const proto = Original.prototype as { constructor: unknown }
  ;(target as Record<string, unknown>)[name] = Wrapped
  proto.constructor = Wrapped

  return () => {
    if (proto.constructor === Wrapped) proto.constructor = Original
    if ((target as Record<string, unknown>)[name] === Wrapped) {
      ;(target as Record<string, unknown>)[name] = Original
    }
  }
}

export function patchWebSocket(target: Win, recorder: Recorder): (() => void) | undefined {
  const Socket = target.WebSocket
  if (typeof Socket !== 'function') return undefined

  const records = new WeakMap<WebSocket, RequestRecord>()
  const proto = Socket.prototype
  const send = proto.send

  const restoreSend = replaceProperty(
    proto,
    'send',
    function (this: WebSocket, data: Parameters<WebSocket['send']>[0]) {
      const result = send.call(this, data)
      const record = records.get(this)
      if (record && this.readyState === 1) {
        try {
          recorder.frame(record, true, payload(data))
        } catch {}
      }
      return result
    },
  )

  const restore = replaceConstructor<WebSocket>(target, 'WebSocket', (socket, args) => {
    const record = recorder.begin({
      type: 'WebSocket',
      request: {
        url: absoluteUrl(target, socket.url || String(args[0])),
        method: 'GET',
        headers: {},
      },
      initiator: scriptInitiator(2),
    })
    records.set(socket, record)

    socket.addEventListener('open', () =>
      recorder.respond(record, {
        url: record.request.url,
        status: 101,
        statusText: 'Switching Protocols',
        headers: socket.protocol ? { 'sec-websocket-protocol': socket.protocol } : {},
        mimeType: '',
      }),
    )
    socket.addEventListener('message', (event) =>
      recorder.frame(record, false, payload(event.data)),
    )
    socket.addEventListener('error', () => {
      if (!record.response) recorder.fail(record, 'net::ERR_CONNECTION_FAILED')
    })
    socket.addEventListener('close', (event) => {
      recorder.close(record, event.code, event.reason)
      if (record.response) recorder.finish(record, { timestamp: now() })
    })
  })

  return () => {
    restoreSend()
    restore?.()
  }
}

export function patchEventSource(target: Win, recorder: Recorder): (() => void) | undefined {
  const Source = target.EventSource
  if (typeof Source !== 'function') return undefined

  const records = new WeakMap<EventSource, { record: RequestRecord; types: Set<string> }>()
  const proto = Source.prototype
  const addEventListener = proto.addEventListener

  const listen = (source: EventSource, type: string) => {
    const entry = records.get(source)
    if (!entry || entry.types.has(type)) return
    entry.types.add(type)
    addEventListener.call(source, type, (event: Event) => {
      const message = event as MessageEvent
      recorder.message(entry.record, {
        method: 'Network.eventSourceMessageReceived',
        params: {
          requestId: entry.record.id,
          timestamp: now(),
          eventName: type,
          eventId: message.lastEventId ?? '',
          data: truncatePayload(String(message.data ?? '')),
        },
      })
    })
  }

  // Named events only reach listeners for their own type, so follow the types the page uses.
  const restoreListen = replaceProperty(
    proto,
    'addEventListener',
    function (this: EventSource, type: string, ...rest: unknown[]) {
      if (type !== 'open' && type !== 'error') {
        try {
          listen(this, type)
        } catch {}
      }
      return (addEventListener as (...args: unknown[]) => void).call(this, type, ...rest)
    },
  )

  const restore = replaceConstructor<EventSource>(target, 'EventSource', (source, args) => {
    const record = recorder.begin({
      type: 'EventSource',
      request: {
        url: absoluteUrl(target, source.url || String(args[0])),
        method: 'GET',
        headers: { accept: 'text/event-stream' },
      },
      initiator: scriptInitiator(2),
    })
    records.set(source, { record, types: new Set() })
    listen(source, 'message')

    addEventListener.call(source, 'open', () => {
      if (record.response) return
      recorder.respond(record, {
        url: record.request.url,
        status: 200,
        statusText: 'OK',
        headers: { 'content-type': 'text/event-stream' },
        mimeType: 'text/event-stream',
      })
    })
    addEventListener.call(source, 'error', () => {
      if (source.readyState !== 2) return
      if (record.response) recorder.finish(record, { timestamp: now() })
      else recorder.fail(record, 'net::ERR_FAILED')
    })
  })

  const close = proto.close
  const restoreClose = replaceProperty(proto, 'close', function (this: EventSource) {
    const entry = records.get(this)
    if (entry && !entry.record.finished && !entry.record.failed) {
      recorder.finish(entry.record, { timestamp: now() })
    }
    return close.call(this)
  })

  return () => {
    restoreListen()
    restoreClose()
    restore?.()
  }
}
