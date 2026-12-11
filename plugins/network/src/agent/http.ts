import { captureStack, replaceProperty } from '@hinano/agent'
import type { Headers as HeaderMap, Initiator, NetworkRequest } from '@hinano/protocol'
import {
  bodyLimit,
  bytesBody,
  describeBody,
  isTextMime,
  MAX_BODY,
  MAX_INLINE_POST_DATA,
  readStream,
  replayableBody,
  shouldCapture,
  textBody,
} from './body'
import type { StoredBody } from './body'
import { ABORTED, now } from './recorder'
import type { Recorder, RequestRecord } from './recorder'

type Win = typeof globalThis

export function scriptInitiator(skip: number): Initiator {
  const stack = captureStack(skip + 1)
  const top = stack?.callFrames[0]
  return top ? { type: 'script', url: top.url, stack } : { type: 'other' }
}

export function absoluteUrl(target: Win, url: string): string {
  try {
    return new URL(url, target.location?.href).href
  } catch {
    return url
  }
}

function headerMap(init: unknown): HeaderMap {
  const result: HeaderMap = {}
  if (!init) return result
  try {
    new Headers(init as HeadersInit).forEach((value, key) => (result[key] = value))
  } catch {}
  return result
}

export function mimeOf(headers: HeaderMap): string {
  return (headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase()
}

function lengthOf(headers: HeaderMap): number | undefined {
  const value = Number(headers['content-length'])
  return headers['content-length'] && Number.isFinite(value) ? value : undefined
}

export function attachPostData(record: RequestRecord, text: string | undefined) {
  if (text === undefined) return
  record.postData = text.length > MAX_BODY ? text.slice(0, MAX_BODY) : text
  record.request.hasPostData = true
  if (text.length <= MAX_INLINE_POST_DATA) record.request.postData = text
}

export function patchFetch(target: Win, recorder: Recorder): (() => void) | undefined {
  const original = target.fetch
  if (typeof original !== 'function') return undefined

  const capture = (
    record: RequestRecord,
    response: Response,
    onError: (error: unknown) => void,
  ) => {
    const headers = headerMap(response.headers)
    const mimeType = mimeOf(headers)
    const length = lengthOf(headers)
    recorder.respond(record, {
      url: response.url || record.request.url,
      status: response.status,
      statusText: response.statusText,
      headers,
      mimeType,
      encodedDataLength: length,
    })

    if (!response.body || response.type === 'opaque' || !shouldCapture(mimeType, length)) {
      recorder.finish(record, { encodedDataLength: length ?? 0 })
      return
    }

    readStream(response.clone().body!, bodyLimit(mimeType)).then(({ bytes, size, truncated }) => {
      recorder.store(record, bytesBody(bytes, mimeType, truncated))
      recorder.finish(record, {
        encodedDataLength: length ?? size,
        decodedBodySize: size,
        bodyTruncated: truncated || undefined,
      })
    }, onError)
  }

  const begin = (input: unknown, init: RequestInit | undefined): RequestRecord => {
    const request = typeof Request === 'function' && input instanceof Request ? input : undefined
    const url = absoluteUrl(target, request ? request.url : String(input))
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const headers = headerMap(init?.headers ?? request?.headers)

    const info: NetworkRequest = { url, method, headers }
    const record = recorder.begin({ type: 'Fetch', request: info, initiator: scriptInitiator(2) })
    const body = init?.body

    if (body !== undefined && body !== null) {
      attachPostData(record, describeBody(body))
    } else if (request?.body && method !== 'GET' && method !== 'HEAD') {
      record.request.hasPostData = true
      request
        .clone()
        .text()
        .then((text) => attachPostData(record, text))
        .catch(() => undefined)
    }

    const replayBody = replayableBody(body)
    record.replay = () =>
      void target
        .fetch(url, {
          method,
          headers,
          body: (body === undefined ? record.postData : replayBody) as BodyInit | undefined,
          credentials: init?.credentials ?? request?.credentials,
          mode: init?.mode ?? request?.mode,
        })
        .catch(() => undefined)

    return record
  }

  const wrapped = function (this: unknown, ...args: Parameters<typeof fetch>) {
    let record: RequestRecord | undefined
    try {
      record = begin(args[0], args[1])
    } catch {}

    const promise = original.apply(this ?? target, args)
    if (!record) return promise

    // Chained, so a rejection the page leaves unhandled still reaches `unhandledrejection`.
    const active = record
    const onError = (error: unknown) => {
      const signal = args[1]?.signal ?? (args[0] as Partial<Request> | null)?.signal
      recorder.fail(
        active,
        signal?.aborted || (error as Error)?.name === 'AbortError' ? ABORTED : String(error),
      )
    }
    return promise.then(
      (response) => {
        try {
          capture(active, response, onError)
        } catch {}
        return response
      },
      (error: unknown) => {
        try {
          onError(error)
        } catch {}
        throw error
      },
    )
  }

  return replaceProperty(target, 'fetch', wrapped)
}

interface XhrState {
  method: string
  url: string
  headers: HeaderMap
  record?: RequestRecord
}

function parseHeaders(raw: string): HeaderMap {
  const result: HeaderMap = {}
  for (const line of raw.trim().split(/[\r\n]+/)) {
    const index = line.indexOf(':')
    if (index > 0) result[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim()
  }
  return result
}

function xhrBody(xhr: XMLHttpRequest, mimeType: string): StoredBody | undefined {
  switch (xhr.responseType) {
    case '':
    case 'text':
      return textBody(xhr.responseText)
    case 'json':
      return textBody(JSON.stringify(xhr.response) ?? '')
    case 'document':
      return xhr.responseXML?.documentElement
        ? textBody(xhr.responseXML.documentElement.outerHTML)
        : undefined
    case 'arraybuffer': {
      const buffer = xhr.response as ArrayBuffer | null
      if (!buffer) return undefined
      const limit = bodyLimit(mimeType)
      const bytes = new Uint8Array(buffer.slice(0, limit))
      return bytesBody(bytes, mimeType, buffer.byteLength > limit)
    }
    case 'blob': {
      const blob = xhr.response as Blob | null
      if (!blob) return undefined
      const limit = bodyLimit(mimeType)
      return {
        blob: blob.size > limit ? blob.slice(0, limit) : blob,
        binary: !!mimeType && !isTextMime(mimeType),
        size: blob.size,
        truncated: blob.size > limit,
      }
    }
  }
  return undefined
}

export function patchXhr(target: Win, recorder: Recorder): (() => void) | undefined {
  const Xhr = target.XMLHttpRequest
  if (typeof Xhr !== 'function') return undefined

  const proto = Xhr.prototype
  const { open, send, setRequestHeader } = proto
  const states = new WeakMap<XMLHttpRequest, XhrState>()

  const wrappedOpen = function (this: XMLHttpRequest, method: string, url: string | URL) {
    try {
      states.set(this, {
        method: String(method).toUpperCase(),
        url: absoluteUrl(target, String(url)),
        headers: {},
      })
    } catch {}
    return (open as (...args: unknown[]) => void).apply(this, Array.from(arguments))
  }

  const wrappedSetHeader = function (this: XMLHttpRequest, name: string, value: string) {
    const state = states.get(this)
    if (state) {
      const key = String(name).toLowerCase()
      state.headers[key] = state.headers[key] ? `${state.headers[key]}, ${value}` : String(value)
    }
    return setRequestHeader.call(this, name, value)
  }

  const wrappedSend = function (
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const state = states.get(this)
    if (state) {
      try {
        track(this, state, body)
      } catch {}
    }
    return send.call(this, body)
  }

  const track = (xhr: XMLHttpRequest, state: XhrState, body: unknown) => {
    const { method, url, headers } = state
    const record = recorder.begin({
      type: 'XHR',
      request: { url, method, headers: { ...headers } },
      initiator: scriptInitiator(2),
    })
    state.record = record
    attachPostData(record, describeBody(body))

    const replayBody = replayableBody(body)
    record.replay = () => {
      const next = new target.XMLHttpRequest()
      next.open(method, url)
      next.withCredentials = xhr.withCredentials
      Object.entries(headers).forEach(([key, value]) => next.setRequestHeader(key, value))
      next.send(replayBody as XMLHttpRequestBodyInit | null)
    }

    let outcome: 'error' | 'abort' | 'timeout' | undefined

    const respond = () => {
      if (record.response || xhr.readyState < 2 || state.record !== record) return
      const responseHeaders = parseHeaders(xhr.getAllResponseHeaders())
      recorder.respond(record, {
        url: xhr.responseURL || url,
        status: xhr.status,
        statusText: xhr.statusText,
        headers: responseHeaders,
        mimeType: mimeOf(responseHeaders),
      })
    }

    const onFailure = (event: Event) => (outcome = event.type as typeof outcome)

    const onEnd = () => {
      listeners.forEach(([type, listener]) => xhr.removeEventListener(type, listener))
      if (state.record !== record) return

      if (outcome || xhr.status === 0) {
        recorder.fail(
          record,
          outcome === 'abort'
            ? ABORTED
            : `net::ERR_${outcome === 'timeout' ? 'TIMED_OUT' : 'FAILED'}`,
        )
        return
      }

      respond()
      try {
        const stored = xhrBody(xhr, record.response?.mimeType ?? '')
        if (stored) recorder.store(record, stored)
        const length = Number(xhr.getResponseHeader('content-length'))
        recorder.finish(record, {
          encodedDataLength: length || stored?.size || 0,
          decodedBodySize: stored?.size,
          bodyTruncated: stored?.truncated || undefined,
        })
      } catch {
        recorder.finish(record)
      }
    }

    const listeners: Array<[string, (event: Event) => void]> = [
      ['readystatechange', respond],
      ['error', onFailure],
      ['abort', onFailure],
      ['timeout', onFailure],
      ['loadend', onEnd],
    ]
    listeners.forEach(([type, listener]) => xhr.addEventListener(type, listener))
  }

  const restores = [
    replaceProperty(proto, 'open', wrappedOpen),
    replaceProperty(proto, 'setRequestHeader', wrappedSetHeader),
    replaceProperty(proto, 'send', wrappedSend),
  ]
  return () => restores.forEach((restore) => restore())
}

export function patchBeacon(target: Win, recorder: Recorder): (() => void) | undefined {
  const navigator = target.navigator
  const original = navigator?.sendBeacon
  if (typeof original !== 'function') return undefined

  const wrapped = function (this: Navigator, url: string | URL, data?: BodyInit | null) {
    const queued = original.call(this ?? navigator, url, data)
    try {
      const record = recorder.begin({
        type: 'Beacon',
        request: { url: absoluteUrl(target, String(url)), method: 'POST', headers: {} },
        initiator: scriptInitiator(1),
      })
      attachPostData(record, describeBody(data))
      if (queued) recorder.finish(record, { timestamp: now() })
      else recorder.fail(record, 'net::ERR_FAILED')
    } catch {}
    return queued
  }

  return replaceProperty(navigator, 'sendBeacon', wrapped)
}
