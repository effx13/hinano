import type { StackTrace } from '../runtime'

export type RequestId = string

export type ResourceType =
  | 'Document'
  | 'Stylesheet'
  | 'Image'
  | 'Media'
  | 'Font'
  | 'Script'
  | 'XHR'
  | 'Fetch'
  | 'EventSource'
  | 'WebSocket'
  | 'Beacon'
  | 'Other'

export type Headers = Record<string, string>

export interface NetworkRequest {
  url: string
  method: string
  headers: Headers
  postData?: string
  hasPostData?: boolean
}

/** Phases of a request in milliseconds, taken from Resource Timing when the browser exposes them. */
export interface NetworkTiming {
  queueing?: number
  dns?: number
  connect?: number
  ssl?: number
  waiting?: number
  download?: number
}

export interface NetworkResponse {
  url: string
  status: number
  statusText: string
  headers: Headers
  mimeType: string
  fromDiskCache?: boolean
  encodedDataLength?: number
}

export interface Initiator {
  type: 'parser' | 'script' | 'other'
  url?: string
  stack?: StackTrace
}

/** A WebSocket message. Opcode 1 is text; binary frames carry only a size summary. */
export interface WebSocketFrame {
  opcode: number
  payloadData: string
}

export interface Cookie {
  name: string
  value: string
}

// Event timestamps are epoch milliseconds with sub-millisecond precision
// (`performance.timeOrigin + performance.now()`).
declare module '../messages' {
  interface ProtocolMethods {
    'Network.enable': { params: Record<string, never>; result: Record<string, never> }
    'Network.disable': { params: Record<string, never>; result: Record<string, never> }
    'Network.getResponseBody': {
      params: { requestId: RequestId }
      result: { body: string; base64Encoded: boolean; truncated?: boolean }
    }
    'Network.getRequestPostData': {
      params: { requestId: RequestId }
      result: { postData: string }
    }
    'Network.replayXHR': { params: { requestId: RequestId }; result: Record<string, never> }
    'Network.clearLog': { params: Record<string, never>; result: Record<string, never> }
    'Network.getCookies': { params: Record<string, never>; result: { cookies: Cookie[] } }
    'Network.setCookie': {
      params: { name: string; value: string; path?: string; expires?: number }
      result: { success: boolean }
    }
    'Network.deleteCookies': {
      params: { name: string; path?: string }
      result: Record<string, never>
    }
  }

  interface ProtocolEvents {
    'Network.requestWillBeSent': {
      requestId: RequestId
      request: NetworkRequest
      timestamp: number
      wallTime: number
      type: ResourceType
      initiator: Initiator
    }
    'Network.responseReceived': {
      requestId: RequestId
      timestamp: number
      type: ResourceType
      response: NetworkResponse
    }
    'Network.dataReceived': {
      requestId: RequestId
      timestamp: number
      dataLength: number
    }
    'Network.loadingFinished': {
      requestId: RequestId
      timestamp: number
      encodedDataLength: number
      decodedBodySize?: number
      /** The stored body stops at the size cap. */
      bodyTruncated?: boolean
      timing?: NetworkTiming
    }
    'Network.loadingFailed': {
      requestId: RequestId
      timestamp: number
      type: ResourceType
      errorText: string
      canceled?: boolean
    }
    'Network.webSocketCreated': { requestId: RequestId; url: string }
    'Network.webSocketFrameSent': {
      requestId: RequestId
      timestamp: number
      response: WebSocketFrame
    }
    'Network.webSocketFrameReceived': {
      requestId: RequestId
      timestamp: number
      response: WebSocketFrame
    }
    'Network.webSocketClosed': {
      requestId: RequestId
      timestamp: number
      code?: number
      reason?: string
    }
    'Network.eventSourceMessageReceived': {
      requestId: RequestId
      timestamp: number
      eventName: string
      eventId: string
      data: string
    }
    /** The page changed its URL without reloading, through `history.pushState` or back/forward. */
    'Network.navigated': { url: string; timestamp: number }
  }
}
