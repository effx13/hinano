import type {
  Headers,
  Initiator,
  NetworkTiming,
  ProtocolEvents,
  RequestId,
  ResourceType,
  Session,
} from '@hinano/protocol'
import { batch, createSignal } from 'solid-js'
import { createStore, produce, unwrap } from 'solid-js/store'
import { isFailed, nameOf } from './format'

export const MAX_ENTRIES = 500
const MAX_MESSAGES = 500

/**
 * One WebSocket frame or EventSource message on a {@link NetworkEntry}.
 *
 * @remarks
 * Each entry keeps its last 500 messages; older ones are dropped. WebSocket text payloads over
 * 64 KB are cut and end with `…`, and binary frames are not captured, only their size.
 */
export interface NetworkMessage {
  /** `sent` and `received` are WebSocket frames; `event` is an EventSource message. */
  kind: 'sent' | 'received' | 'event'
  /** When the message was sent or received, in epoch milliseconds. */
  timestamp: number
  /**
   * The text payload. Binary WebSocket frames hold a placeholder such as `(binary, 42 bytes)`
   * instead of the bytes.
   */
  data: string
  /** WebSocket opcode: `1` for text and `2` for binary. Not set for EventSource messages. */
  opcode?: number
  /** EventSource event type, such as `message` or a custom `event:` name. */
  eventName?: string
  /** EventSource `lastEventId`, or an empty string when the server sent none. */
  eventId?: string
}

/**
 * One request as shown in the Network panel: fetch, XMLHttpRequest, `sendBeacon`, WebSocket,
 * EventSource, or a resource the browser loaded on its own (scripts, images, fonts and so on,
 * read from Resource Timing). Timestamps are epoch milliseconds.
 *
 * @remarks
 * Entries are live records that change as the response arrives. Read them again after the
 * {@link NetworkService.subscribe} listener fires instead of caching fields. Bodies are not
 * stored on the entry; fetch them with {@link NetworkService.getResponseBody}.
 *
 * @see {@link toCurl} and {@link toFetch} to turn an entry back into code.
 */
export interface NetworkEntry {
  /** Id used by the `Network` protocol domain and by {@link NetworkService.getResponseBody}. */
  id: RequestId
  /** What made the request, such as `Fetch`, `XHR`, `Script` or `WebSocket`. */
  type: ResourceType
  /** The request URL. Updated to the final URL when the response came from a redirect. */
  url: string
  /** Last path segment plus the query string, like the Name column in Chrome DevTools. */
  name: string
  /** HTTP method in upper case. WebSockets and EventSources report `GET`. */
  method: string
  /**
   * Headers the page set on the request. Headers the browser adds itself, such as `Cookie` or
   * `User-Agent`, are not visible to page scripts and are missing.
   */
  requestHeaders: Headers
  /**
   * The request body, when it is text of 64 KB or less. Larger bodies leave this unset with
   * {@link NetworkEntry.hasPostData} `true`; read them with
   * {@link NetworkService.getRequestPostData}.
   */
  postData?: string
  /** Whether the request had a body, even if {@link NetworkEntry.postData} is not inlined. */
  hasPostData?: boolean
  /** Where the request came from, such as a script stack or the parser. */
  initiator: Initiator
  /** When the request started. */
  start: number
  /** When the response headers arrived. */
  responseTime?: number
  /** When the request finished, failed, or the socket closed. Unset while it is pending. */
  end?: number
  /** HTTP status code. `0` for opaque or network-level responses; unset while pending. */
  status?: number
  /** HTTP reason phrase. Often empty over HTTP/2 and HTTP/3. */
  statusText?: string
  /**
   * Response headers readable by the page. Cross-origin responses only expose CORS-safelisted
   * headers and those listed in `Access-Control-Expose-Headers`.
   */
  responseHeaders?: Headers
  /** Response MIME type without parameters, such as `application/json`. */
  mimeType?: string
  /** Bytes over the network when known, otherwise the body size. */
  size?: number
  /**
   * The response came from a cache (or, in some browsers, a service worker) without any network
   * transfer, as far as Resource Timing tells. {@link NetworkEntry.size} is then the body size.
   */
  cached?: boolean
  /** Size of the decoded response body in bytes, when the browser reports it. */
  decodedSize?: number
  /** The captured response body is incomplete because it went over the size limit. */
  truncated?: boolean
  /** Connection and transfer phases from Resource Timing, when the browser exposes them. */
  timing?: NetworkTiming
  /** `true` once the request has finished or failed. Sockets stay unfinished until closed. */
  finished: boolean
  /** Error text when the request failed at the network level, such as a CORS or DNS error. */
  failed?: string
  /** The request was aborted, for example with an `AbortController`. */
  canceled?: boolean
  /** Close code and reason once a WebSocket has closed. */
  closed?: { code?: number; reason?: string }
  /** WebSocket frames and EventSource messages, oldest first. Empty for other requests. */
  messages: NetworkMessage[]
}

/**
 * A captured response body, as returned by {@link NetworkService.getResponseBody}.
 *
 * @remarks
 * Text bodies are kept up to 1 MB and binary bodies up to 256 KB. Anything larger comes back
 * cut short with `truncated: true`.
 */
export interface ResponseBody {
  /** The body as text, or as base64 when {@link ResponseBody.base64Encoded} is `true`. */
  body: string
  /** `true` for binary data such as images, which is returned as base64. */
  base64Encoded: boolean
  /** The body went over the size limit and only its beginning was kept. */
  truncated?: boolean
}

type Events = ProtocolEvents

interface Draft {
  byId: Record<string, NetworkEntry>
  order: string[]
}

export interface NetworkStoreOptions {
  onFailedCount?: (count: number) => void
  preserveLog?: () => boolean
}

export function createNetworkStore(session: Session, options: NetworkStoreOptions = {}) {
  const [state, setState] = createStore<Draft>({
    byId: {},
    order: [],
  })
  const [recording, setRecording] = createSignal(true)
  const [selected, select] = createSignal<RequestId>()
  const listeners = new Set<() => void>()
  const bodies = new Map<string, Promise<ResponseBody>>()
  let queue: Array<(draft: Draft) => void> = []
  let failedCount = 0

  const flush = () => {
    const tasks = queue
    queue = []
    batch(() => setState(produce((draft) => tasks.forEach((task) => task(draft)))))
    const failed = state.order.reduce((count, id) => count + (isFailed(state.byId[id]!) ? 1 : 0), 0)
    if (failed !== failedCount) options.onFailedCount?.((failedCount = failed))
    listeners.forEach((listener) => listener())
  }

  const enqueue = (task: (draft: Draft) => void) => {
    if (!queue.length) queueMicrotask(flush)
    queue.push(task)
  }

  const update = (id: RequestId, change: (entry: NetworkEntry) => void) =>
    enqueue((draft) => {
      const entry = draft.byId[id]
      if (entry) change(entry)
    })

  const onRequest = (event: Events['Network.requestWillBeSent']) => {
    if (!recording()) return
    enqueue((draft) => {
      if (draft.byId[event.requestId]) return
      const { request } = event
      draft.byId[event.requestId] = {
        id: event.requestId,
        type: event.type,
        url: request.url,
        name: nameOf(request.url),
        method: request.method,
        requestHeaders: request.headers,
        postData: request.postData,
        hasPostData: request.hasPostData,
        initiator: event.initiator,
        start: event.timestamp,
        finished: false,
        messages: [],
      }
      draft.order.push(event.requestId)
      while (draft.order.length > MAX_ENTRIES) {
        const evicted = draft.order.shift()!
        delete draft.byId[evicted]
        bodies.delete(evicted)
      }
    })
  }

  const onResponse = (event: Events['Network.responseReceived']) =>
    update(event.requestId, (entry) => {
      const { response } = event
      entry.responseTime = event.timestamp
      entry.status = response.status
      entry.statusText = response.statusText
      entry.responseHeaders = response.headers
      entry.mimeType = response.mimeType
      if (response.url && response.url !== entry.url) entry.url = response.url
    })

  const onFinished = (event: Events['Network.loadingFinished']) =>
    update(event.requestId, (entry) => {
      entry.finished = true
      entry.end = event.timestamp
      entry.size = event.encodedDataLength || event.decodedBodySize || entry.size
      entry.cached = !event.encodedDataLength && !!event.decodedBodySize
      if (event.decodedBodySize !== undefined) entry.decodedSize = event.decodedBodySize
      if (event.bodyTruncated) entry.truncated = true
      if (event.timing) entry.timing = event.timing
    })

  const onFailed = (event: Events['Network.loadingFailed']) =>
    update(event.requestId, (entry) => {
      entry.finished = true
      entry.end = event.timestamp
      entry.failed = event.errorText
      if (event.canceled) entry.canceled = true
    })

  const pushMessage = (id: RequestId, message: NetworkMessage) =>
    update(id, (entry) => {
      entry.messages.push(message)
      if (entry.messages.length > MAX_MESSAGES) entry.messages.shift()
    })

  const frame = (kind: 'sent' | 'received') => (event: Events['Network.webSocketFrameSent']) =>
    pushMessage(event.requestId, {
      kind,
      timestamp: event.timestamp,
      data: event.response.payloadData,
      opcode: event.response.opcode,
    })

  const reset = () => {
    queue = []
    bodies.clear()
    setState({ byId: {}, order: [] })
    if (failedCount) options.onFailedCount?.((failedCount = 0))
    listeners.forEach((listener) => listener())
  }

  const clear = () => {
    reset()
    void session.send('Network.clearLog', {}).catch(() => undefined)
  }

  const disposers = [
    session.on('Network.requestWillBeSent', onRequest),
    session.on('Network.responseReceived', onResponse),
    session.on('Network.loadingFinished', onFinished),
    session.on('Network.loadingFailed', onFailed),
    session.on('Network.webSocketFrameSent', frame('sent')),
    session.on('Network.webSocketFrameReceived', frame('received')),
    session.on('Network.webSocketClosed', (event) =>
      update(event.requestId, (entry) => {
        entry.closed = { code: event.code, reason: event.reason }
        entry.end = event.timestamp
      }),
    ),
    session.on('Network.eventSourceMessageReceived', (event) =>
      pushMessage(event.requestId, {
        kind: 'event',
        timestamp: event.timestamp,
        data: event.data,
        eventName: event.eventName,
        eventId: event.eventId,
      }),
    ),
    session.on('Network.navigated', () => {
      if (!options.preserveLog?.()) clear()
    }),
  ]

  void session.send('Network.enable', {}).catch(() => undefined)

  const getResponseBody = (id: RequestId): Promise<ResponseBody> => {
    let pending = bodies.get(id)
    if (!pending) {
      pending = session.send('Network.getResponseBody', { requestId: id })
      bodies.set(id, pending)
      pending.catch(() => bodies.delete(id))
    }
    return pending
  }

  return {
    entries: () => state.order.map((id) => state.byId[id]!),
    get: (id: RequestId): NetworkEntry | undefined => state.byId[id],
    recording,
    setRecording,
    selected,
    select,
    clear,
    getResponseBody,
    getRequestPostData: (id: RequestId) =>
      session
        .send('Network.getRequestPostData', { requestId: id })
        .then((result) => result.postData),
    replay: (id: RequestId) => session.send('Network.replayXHR', { requestId: id }),
    snapshot: (): readonly NetworkEntry[] => {
      const raw = unwrap(state)
      return raw.order.map((id) => raw.byId[id]!)
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose: () => disposers.forEach((off) => off()),
  }
}

export type NetworkStore = ReturnType<typeof createNetworkStore>
