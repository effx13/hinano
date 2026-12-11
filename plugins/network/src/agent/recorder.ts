import type { AgentEvent, DomainContext } from '@hinano/agent'
import type {
  Initiator,
  NetworkRequest,
  NetworkResponse,
  ProtocolEvents,
  RequestId,
  ResourceType,
  WebSocketFrame,
} from '@hinano/protocol'
import type { StoredBody } from './body'

export const MAX_REQUESTS = 500
export const MAX_FRAMES = 500
export const MAX_FRAME_PAYLOAD = 64 * 1024
export const ABORTED = 'net::ERR_ABORTED'
const BODY_BUDGET = 16 * 1024 * 1024

type Event<E extends keyof ProtocolEvents> = AgentEvent<E>

export interface RequestRecord {
  id: RequestId
  type: ResourceType
  request: NetworkRequest
  start: number
  initiator: Initiator
  response?: NetworkResponse
  responseTime?: number
  finished?: ProtocolEvents['Network.loadingFinished']
  failed?: ProtocolEvents['Network.loadingFailed']
  closed?: ProtocolEvents['Network.webSocketClosed']
  body?: StoredBody
  postData?: string
  // Re-issues the request through the patched APIs.
  replay?: () => void
  // Reads the body on demand when it was not captured, such as a script tag.
  load?: () => Promise<StoredBody | undefined>
  messages: Array<
    Event<
      | 'Network.webSocketFrameSent'
      | 'Network.webSocketFrameReceived'
      | 'Network.eventSourceMessageReceived'
    >
  >
}

export interface BeginOptions {
  type: ResourceType
  request: NetworkRequest
  initiator: Initiator
  start?: number
}

function sizeOf(body: StoredBody | undefined): number {
  if (!body) return 0
  return body.bytes?.length ?? body.text?.length ?? body.blob?.size ?? 0
}

export function now(): number {
  return performance.timeOrigin + performance.now()
}

export function truncatePayload(text: string): string {
  return text.length > MAX_FRAME_PAYLOAD ? `${text.slice(0, MAX_FRAME_PAYLOAD)}…` : text
}

export type Recorder = ReturnType<typeof createRecorder>

export function createRecorder(emit: DomainContext['emit']) {
  const records = new Map<RequestId, RequestRecord>()
  let nextId = 0
  let bodyBytes = 0
  let stopped = false

  const dropBody = (record: RequestRecord) => {
    bodyBytes -= sizeOf(record.body)
    record.body = undefined
  }

  const release = (record: RequestRecord) => {
    dropBody(record)
    record.replay = undefined
    record.load = undefined
    record.messages.length = 0
  }

  const begin = (options: BeginOptions): RequestRecord => {
    // Wrappers that could not be removed call the page's API when this throws.
    if (stopped) throw new Error()
    const record: RequestRecord = {
      id: `n${++nextId}`,
      type: options.type,
      request: options.request,
      start: options.start ?? now(),
      initiator: options.initiator,
      messages: [],
    }
    records.set(record.id, record)

    if (records.size > MAX_REQUESTS) {
      const oldest = records.values().next().value
      if (oldest) {
        release(oldest)
        records.delete(oldest.id)
      }
    }

    emit('Network.requestWillBeSent', requestEvent(record).params)
    return record
  }

  const respond = (record: RequestRecord, response: NetworkResponse, timestamp = now()) => {
    record.response = response
    record.responseTime = timestamp
    emit('Network.responseReceived', responseEvent(record)!.params)
  }

  const finish = (
    record: RequestRecord,
    details: Partial<Omit<ProtocolEvents['Network.loadingFinished'], 'requestId'>> = {},
  ) => {
    record.finished = {
      ...record.finished,
      requestId: record.id,
      timestamp: now(),
      encodedDataLength: 0,
      ...details,
    }
    emit('Network.loadingFinished', record.finished)
  }

  const fail = (record: RequestRecord, errorText: string) => {
    if (record.failed || record.finished) return
    record.failed = { requestId: record.id, timestamp: now(), type: record.type, errorText }
    if (errorText === ABORTED) record.failed.canceled = true
    emit('Network.loadingFailed', record.failed)
  }

  const store = (record: RequestRecord, body: StoredBody) => {
    if (!records.has(record.id)) return
    dropBody(record)
    record.body = body
    bodyBytes += sizeOf(body)

    for (const item of records.values()) {
      if (bodyBytes <= BODY_BUDGET) break
      if (item !== record) dropBody(item)
    }
  }

  const message = (record: RequestRecord, event: RequestRecord['messages'][number]) => {
    record.messages.push(event)
    if (record.messages.length > MAX_FRAMES) record.messages.shift()
    emit(event.method, event.params as never)
  }

  const frame = (record: RequestRecord, sent: boolean, response: WebSocketFrame) =>
    message(record, {
      method: sent ? 'Network.webSocketFrameSent' : 'Network.webSocketFrameReceived',
      params: { requestId: record.id, timestamp: now(), response },
    })

  const close = (record: RequestRecord, code?: number, reason?: string) => {
    if (record.closed) return
    record.closed = { requestId: record.id, timestamp: now(), code, reason }
    emit('Network.webSocketClosed', record.closed)
  }

  const replay = (): AgentEvent[] => {
    const events: AgentEvent[] = []
    for (const record of records.values()) {
      events.push(requestEvent(record))
      const response = responseEvent(record)
      if (response) events.push(response)
      events.push(...record.messages)
      if (record.closed) events.push({ method: 'Network.webSocketClosed', params: record.closed })
      if (record.finished)
        events.push({ method: 'Network.loadingFinished', params: record.finished })
      if (record.failed) events.push({ method: 'Network.loadingFailed', params: record.failed })
    }
    return events
  }

  const clear = () => {
    records.forEach(release)
    records.clear()
    bodyBytes = 0
  }

  const stop = () => {
    stopped = true
    clear()
  }

  return {
    records,
    begin,
    respond,
    finish,
    fail,
    store,
    frame,
    message,
    close,
    replay,
    clear,
    stop,
    get: (id: RequestId) => records.get(id),
  }
}

function requestEvent(record: RequestRecord): AgentEvent<'Network.requestWillBeSent'> {
  return {
    method: 'Network.requestWillBeSent',
    params: {
      requestId: record.id,
      request: record.request,
      timestamp: record.start,
      wallTime: record.start,
      type: record.type,
      initiator: record.initiator,
    },
  }
}

function responseEvent(record: RequestRecord): AgentEvent<'Network.responseReceived'> | undefined {
  if (!record.response) return undefined
  return {
    method: 'Network.responseReceived',
    params: {
      requestId: record.id,
      timestamp: record.responseTime ?? record.start,
      type: record.type,
      response: record.response,
    },
  }
}
