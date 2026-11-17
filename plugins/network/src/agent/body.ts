export const MAX_BODY = 1024 * 1024
export const MAX_BINARY_BODY = 256 * 1024
export const MAX_INLINE_POST_DATA = 64 * 1024

const TEXT_MIME =
  /^text\/|json|javascript|ecmascript|xml|html|css|svg|graphql|x-www-form-urlencoded/i
const SKIP_MIME = /^(video|audio)\/|event-stream|octet-stream|zip|pdf|wasm/i

export interface StoredBody {
  text?: string
  bytes?: Uint8Array
  blob?: Blob
  binary: boolean
  size: number
  truncated: boolean
}

export interface DecodedBody {
  body: string
  base64Encoded: boolean
  truncated?: boolean
}

export function isTextMime(mimeType: string): boolean {
  return TEXT_MIME.test(mimeType)
}

// Whether a fetch response body is worth teeing; streams and media are left alone.
export function shouldCapture(mimeType: string, length: number | undefined): boolean {
  if (SKIP_MIME.test(mimeType)) return false
  if (isTextMime(mimeType) || !mimeType) return true
  return length === undefined || length <= MAX_BINARY_BODY
}

export function bodyLimit(mimeType: string): number {
  return isTextMime(mimeType) || !mimeType ? MAX_BODY : MAX_BINARY_BODY
}

export async function readStream(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<{ bytes: Uint8Array; size: number; truncated: boolean }> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  let truncated = false

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const room = limit - size
    chunks.push(value.length > room ? value.subarray(0, room) : value)
    size += value.length
    if (size >= limit) {
      truncated = size > limit
      void reader.cancel().catch(() => undefined)
      break
    }
  }

  const bytes = new Uint8Array(Math.min(size, limit))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return { bytes, size, truncated }
}

export function textBody(text: string): StoredBody {
  const truncated = text.length > MAX_BODY
  return {
    text: truncated ? text.slice(0, MAX_BODY) : text,
    binary: false,
    size: text.length,
    truncated,
  }
}

export function bytesBody(bytes: Uint8Array, mimeType: string, truncated = false): StoredBody {
  return { bytes, binary: !isTextMime(mimeType) && !!mimeType, size: bytes.length, truncated }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + 0x8000) as never)
  }
  return btoa(binary)
}

export async function decodeBody(stored: StoredBody): Promise<DecodedBody> {
  let bytes = stored.bytes
  if (stored.blob) bytes = new Uint8Array(await stored.blob.slice(0, MAX_BODY).arrayBuffer())
  const truncated = stored.truncated || undefined

  if (stored.text !== undefined) return { body: stored.text, base64Encoded: false, truncated }
  if (!bytes) return { body: '', base64Encoded: false }
  if (stored.binary) return { body: toBase64(bytes), base64Encoded: true, truncated }
  return { body: new TextDecoder().decode(bytes), base64Encoded: false, truncated }
}

function formDataText(form: FormData): string {
  const parts: string[] = []
  form.forEach((value, key) => {
    const text =
      typeof value === 'string' ? value : `(${value.name || 'blob'}, ${value.size} bytes)`
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(text)}`)
  })
  return parts.join('&')
}

// Summarizes a request body as text, the way it appears in the Payload tab.
export function describeBody(body: unknown): string | undefined {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') return body
  if (typeof URLSearchParams === 'function' && body instanceof URLSearchParams) {
    return body.toString()
  }
  if (typeof FormData === 'function' && body instanceof FormData) return formDataText(body)
  if (typeof Blob === 'function' && body instanceof Blob) {
    return `(Blob, ${body.size} bytes${body.type ? `, ${body.type}` : ''})`
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const view =
      body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(view.subarray(0, MAX_BODY))
    } catch {
      return `(binary, ${view.length} bytes)`
    }
  }
  if (typeof ReadableStream === 'function' && body instanceof ReadableStream) return '(stream)'
  return String(body)
}

// Keeps the original body for replay only when it is cheap to hold on to.
export function replayableBody(body: unknown): unknown {
  if (typeof body === 'string') return body.length <= MAX_BODY ? body : undefined
  if (typeof Blob === 'function' && body instanceof Blob) {
    return body.size <= MAX_BODY ? body : undefined
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    return body.byteLength <= MAX_BODY ? body : undefined
  }
  if (typeof ReadableStream === 'function' && body instanceof ReadableStream) return undefined
  return body
}
