import type { Reply } from './decide'

/** The response side of an XMLHttpRequest, as the page sees it. */
export interface View {
  readonly readyState: number
  readonly status: number
  readonly statusText: string
  readonly responseURL: string
  readonly response: unknown
  readonly responseText: string
  readonly responseXML: Document | null
  getResponseHeader(name: string): string | null
  getAllResponseHeaders(): string
}

const FIELDS = [
  'readyState',
  'status',
  'statusText',
  'responseURL',
  'response',
  'responseText',
  'responseXML',
] as const
const METHODS = ['getResponseHeader', 'getAllResponseHeaders'] as const

/** Makes `xhr` show `view` instead of its own response until the returned function runs. */
export function shadow(xhr: XMLHttpRequest, view: View): () => void {
  for (const key of FIELDS) {
    Object.defineProperty(xhr, key, { configurable: true, get: () => view[key] })
  }
  for (const key of METHODS) {
    const value = (name: string) => view[key](name)
    Object.defineProperty(xhr, key, { configurable: true, writable: true, value })
  }
  return () => {
    const own = xhr as unknown as Record<string, unknown>
    for (const key of [...FIELDS, ...METHODS]) delete own[key]
  }
}

export const isText = (xhr: XMLHttpRequest) =>
  xhr.responseType === '' || xhr.responseType === 'text'

export function invalidState(message: string): DOMException {
  return new DOMException(message, 'InvalidStateError')
}

function guardText(xhr: XMLHttpRequest) {
  if (!isText(xhr)) {
    throw invalidState(`responseText is not available for responseType '${xhr.responseType}'`)
  }
}

/** What a request shows before any response has arrived, or after it failed. */
export function emptyView(xhr: XMLHttpRequest, readyState: () => number): View {
  return {
    get readyState() {
      return readyState()
    },
    status: 0,
    statusText: '',
    responseURL: '',
    get response() {
      return isText(xhr) ? '' : null
    },
    get responseText() {
      guardText(xhr)
      return ''
    },
    responseXML: null,
    getResponseHeader: () => null,
    getAllResponseHeaders: () => '',
  }
}

const HTML = /^\s*text\/html\b/i

function parseDocument(text: string, contentType: string): Document | null {
  const mime = contentType.split(';')[0]!.trim().toLowerCase()
  if (!HTML.test(mime) && !/[/+]xml$/.test(mime)) return null
  try {
    const doc = new DOMParser().parseFromString(text, mime as DOMParserSupportedType)
    return doc.querySelector('parsererror') ? null : doc
  } catch {
    return null
  }
}

function decode(xhr: XMLHttpRequest, reply: Reply): unknown {
  switch (xhr.responseType) {
    case 'json':
      try {
        return JSON.parse(reply.body)
      } catch {
        return null
      }
    case 'arraybuffer':
      return new TextEncoder().encode(reply.body).buffer
    case 'blob':
      return new Blob([reply.body], { type: reply.contentType || 'text/xml' })
    case 'document':
      return parseDocument(reply.body, reply.contentType)
  }
  return reply.body
}

function once<T>(read: () => T): () => T {
  let result: { value: T } | undefined
  return () => (result ??= { value: read() }).value
}

/** What a request answered by a rule shows. */
export function replyView(
  xhr: XMLHttpRequest,
  url: string,
  reply: Reply,
  readyState: () => number,
): View {
  const { status, contentType, body } = reply
  const decoded = once(() => decode(xhr, reply))
  const xml = once(() => (HTML.test(contentType) ? null : parseDocument(body, contentType)))
  return {
    get readyState() {
      return readyState()
    },
    status,
    statusText: '',
    responseURL: url,
    get response() {
      if (isText(xhr)) return readyState() < 3 ? '' : body
      return readyState() < 4 ? null : decoded()
    },
    get responseText() {
      guardText(xhr)
      return readyState() < 3 ? '' : body
    },
    get responseXML() {
      if (xhr.responseType !== '' && xhr.responseType !== 'document') {
        throw invalidState(`responseXML is not available for responseType '${xhr.responseType}'`)
      }
      if (readyState() < 4) return null
      return xhr.responseType === 'document' ? (decoded() as Document | null) : xml()
    },
    getResponseHeader: (name) =>
      contentType && String(name).toLowerCase() === 'content-type' ? contentType : null,
    getAllResponseHeaders: () => (contentType ? `content-type: ${contentType}\r\n` : ''),
  }
}
