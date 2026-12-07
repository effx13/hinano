import type { StackTrace } from '../runtime'

/** Agent-assigned id that ties together every event of one request, WebSocket or EventSource. */
export type RequestId = string

/** What kind of resource a request loads, following CDP's `Network.ResourceType`. */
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

/** HTTP headers. Names are lowercase when they come from `fetch` or `XMLHttpRequest`. */
export type Headers = Record<string, string>

/** The outgoing side of a request. */
export interface NetworkRequest {
  url: string
  /** HTTP method in upper case. Requests seen only through Resource Timing report `'GET'`. */
  method: string
  /** Request headers set by the page. Empty for requests seen only through Resource Timing. */
  headers: Headers
  /**
   * Request body, inlined only when it is text of at most 64 KiB. Use
   * `Network.getRequestPostData` for larger bodies.
   */
  postData?: string
  /** `true` when the request has a body, whether or not it is inlined. */
  hasPostData?: boolean
}

/** Phases of a request in milliseconds, taken from Resource Timing when the browser exposes them. */
export interface NetworkTiming {
  /** From the start of the request until DNS lookup (or sending) began. */
  queueing?: number
  /** DNS lookup. Absent when no lookup happened. */
  dns?: number
  /** TCP connection, including TLS. Absent for reused connections. */
  connect?: number
  /** TLS handshake. Absent for plain HTTP and reused connections. */
  ssl?: number
  /** From sending the request until the first response byte (time to first byte). */
  waiting?: number
  /** From the first to the last response byte. */
  download?: number
}

/** The incoming side of a request. */
export interface NetworkResponse {
  /** Final URL after redirects. */
  url: string
  /** HTTP status. `0` when unknown, as for opaque responses and some Resource Timing entries. */
  status: number
  /** HTTP status text. `''` when the browser does not expose it. */
  statusText: string
  /** Response headers. Empty for requests seen only through Resource Timing. */
  headers: Headers
  /** Lowercase MIME type without parameters, such as `'application/json'`. `''` when unknown. */
  mimeType: string
  /** Reserved for cache hits. The built-in agent does not set it. */
  fromDiskCache?: boolean
  /** Bytes transferred as reported by the browser, or the `content-length` header. */
  encodedDataLength?: number
}

/** What started a request. */
export interface Initiator {
  /**
   * `'script'` when page code called `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or
   * `EventSource`; `'parser'` for resources found through Resource Timing (markup, CSS,
   * images); `'other'` when no script frame could be found.
   */
  type: 'parser' | 'script' | 'other'
  /** URL of the calling script for `'script'`, or of the page for `'parser'` (absent for the main document). */
  url?: string
  /** Call stack at the time of the request. Present for `'script'`. */
  stack?: StackTrace
}

/** A WebSocket message. Opcode 1 is text; binary frames carry only a size summary. */
export interface WebSocketFrame {
  /** `1` for text, `2` for binary. */
  opcode: number
  /** Text payload cut to 64 KiB, or `'(binary, N bytes)'` for binary frames. */
  payloadData: string
}

/** A cookie as read from `document.cookie`, with name and value URI-decoded. */
export interface Cookie {
  name: string
  value: string
}

declare module '../messages' {
  interface ProtocolMethods {
    /**
     * Starts Network events for this client. The agent first replays the requests it has
     * recorded since it was created (the last 500), so a panel opened late still sees page
     * load traffic.
     *
     * @remarks
     * Every timestamp in this domain's events is epoch milliseconds with sub-millisecond
     * precision (`performance.timeOrigin + performance.now()`).
     */
    'Network.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Stops Network events for this client. Recording continues. */
    'Network.disable': { params: Record<string, never>; result: Record<string, never> }
    /**
     * Returns a recorded response body. Text is kept up to 1 MiB and binary up to 256 KiB;
     * binary bodies are base64-encoded. Bodies of resources seen only through Resource
     * Timing are fetched again from the HTTP cache on first request. Fails when no body is
     * available.
     */
    'Network.getResponseBody': {
      params: { requestId: RequestId }
      result: {
        body: string
        /** `true` when `body` is base64 (binary content). */
        base64Encoded: boolean
        /** Set when the stored body stops at the size cap. */
        truncated?: boolean
      }
    }
    /** Returns a request body of up to 1 MiB. Fails when the request had none. */
    'Network.getRequestPostData': {
      params: { requestId: RequestId }
      result: { postData: string }
    }
    /**
     * Sends a recorded `fetch`, XHR or resource request again. The repeat is captured as a
     * new request. Fails for requests that cannot be replayed, such as WebSockets.
     */
    'Network.replayXHR': { params: { requestId: RequestId }; result: Record<string, never> }
    /** Forgets every recorded request and its body. */
    'Network.clearLog': { params: Record<string, never>; result: Record<string, never> }
    /**
     * Cookies visible to page scripts (`document.cookie`), URI-decoded.
     *
     * @see `Storage.getCookies` for the raw values used by the Resources panel.
     */
    'Network.getCookies': { params: Record<string, never>; result: { cookies: Cookie[] } }
    /**
     * Writes a cookie through `document.cookie`. Name and value are URI-encoded, `path`
     * defaults to `'/'`, and `expires` is epoch milliseconds (unlike CDP, which uses
     * seconds). Without `expires` it is a session cookie. `success` reports whether the name
     * is visible afterwards.
     */
    'Network.setCookie': {
      params: { name: string; value: string; path?: string; expires?: number }
      result: { success: boolean }
    }
    /** Expires a cookie at `path` (default `'/'`, and also without a path when omitted). */
    'Network.deleteCookies': {
      params: { name: string; path?: string }
      result: Record<string, never>
    }
  }

  interface ProtocolEvents {
    /** A request started. Also sent for WebSocket and EventSource connections. */
    'Network.requestWillBeSent': {
      requestId: RequestId
      request: NetworkRequest
      /** Epoch milliseconds when the request started. */
      timestamp: number
      /** Same value as `timestamp`: epoch milliseconds (CDP uses seconds here). */
      wallTime: number
      type: ResourceType
      initiator: Initiator
    }
    /** Response headers arrived. */
    'Network.responseReceived': {
      requestId: RequestId
      /** Epoch milliseconds when the response started. */
      timestamp: number
      type: ResourceType
      response: NetworkResponse
    }
    /** CDP's progress event for body chunks. The built-in agent does not currently emit it. */
    'Network.dataReceived': {
      requestId: RequestId
      timestamp: number
      dataLength: number
    }
    /** The request completed. */
    'Network.loadingFinished': {
      requestId: RequestId
      /** Epoch milliseconds when the last byte arrived. */
      timestamp: number
      /** Bytes transferred over the network, falling back to the body size. `0` when unknown. */
      encodedDataLength: number
      /** Size of the decoded body in bytes, when known. */
      decodedBodySize?: number
      /** The stored body stops at the size cap. */
      bodyTruncated?: boolean
      /** Phase breakdown, present when Resource Timing has an entry for the request. */
      timing?: NetworkTiming
    }
    /** The request failed or was aborted. */
    'Network.loadingFailed': {
      requestId: RequestId
      /** Epoch milliseconds. */
      timestamp: number
      type: ResourceType
      /** Error text, such as `'net::ERR_ABORTED'`, `'net::ERR_FAILED'` or the thrown error's message. */
      errorText: string
      /** `true` when the page aborted the request. */
      canceled?: boolean
    }
    /**
     * CDP's WebSocket creation event. The built-in agent does not emit it; it reports a
     * `Network.requestWillBeSent` with type `'WebSocket'` instead.
     */
    'Network.webSocketCreated': { requestId: RequestId; url: string }
    /** The page sent a WebSocket message. At most 500 frames are kept per socket for replay. */
    'Network.webSocketFrameSent': {
      requestId: RequestId
      /** Epoch milliseconds. */
      timestamp: number
      response: WebSocketFrame
    }
    /** The page received a WebSocket message. */
    'Network.webSocketFrameReceived': {
      requestId: RequestId
      /** Epoch milliseconds. */
      timestamp: number
      response: WebSocketFrame
    }
    /** A WebSocket closed. */
    'Network.webSocketClosed': {
      requestId: RequestId
      /** Epoch milliseconds. */
      timestamp: number
      /** Close code, such as `1000`. */
      code?: number
      /** Close reason sent by the server or the page. */
      reason?: string
    }
    /** An `EventSource` received a message. */
    'Network.eventSourceMessageReceived': {
      requestId: RequestId
      /** Epoch milliseconds. */
      timestamp: number
      /** The SSE event type the page listened for, `'message'` for unnamed events. */
      eventName: string
      /** The SSE `id`, or `''`. */
      eventId: string
      /** Message data, cut to 64 KiB. */
      data: string
    }
    /** The page changed its URL without reloading, through `history.pushState` or back/forward. */
    'Network.navigated': {
      url: string
      /** Epoch milliseconds. */
      timestamp: number
    }
  }
}
