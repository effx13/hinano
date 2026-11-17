import type {
  Headers,
  Initiator,
  NetworkTiming,
  ProtocolEvents,
  RequestId,
  ResourceType,
  Session,
} from '@noah/protocol'
import { batch, createSignal } from 'solid-js'
import { createStore, produce, unwrap } from 'solid-js/store'
import { isFailed, nameOf } from './format'

export const MAX_ENTRIES = 500
const MAX_MESSAGES = 500

/** A WebSocket frame or EventSource message. */
export interface NetworkMessage {
  kind: 'sent' | 'received' | 'event'
  timestamp: number
  data: string
  opcode?: number
  eventName?: string
  eventId?: string
}

/** One request as shown in the Network panel. Timestamps are epoch milliseconds. */
export interface NetworkEntry {
  id: RequestId
  type: ResourceType
  url: string
  name: string
  method: string
  requestHeaders: Headers
  postData?: string
  hasPostData?: boolean
  initiator: Initiator
  start: number
  responseTime?: number
  end?: number
  status?: number
  statusText?: string
  responseHeaders?: Headers
  mimeType?: string
  /** Bytes over the network when known, otherwise the body size. */
  size?: number
  decodedSize?: number
  truncated?: boolean
  timing?: NetworkTiming
  finished: boolean
  failed?: string
  canceled?: boolean
  closed?: { code?: number; reason?: string }
  messages: NetworkMessage[]
}

/** A captured response body; binary data is base64. */
export interface ResponseBody {
  body: string
  base64Encoded: boolean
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
