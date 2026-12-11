import { formatDuration } from '@hinano/plugin-kit'
import type { ResourceType } from '@hinano/protocol'
import type { NetworkEntry } from './store'

export type Category =
  | 'All'
  | 'Fetch/XHR'
  | 'Doc'
  | 'CSS'
  | 'JS'
  | 'Font'
  | 'Img'
  | 'Media'
  | 'WS'
  | 'Other'

export const CATEGORIES: readonly Category[] = [
  'All',
  'Fetch/XHR',
  'Doc',
  'CSS',
  'JS',
  'Font',
  'Img',
  'Media',
  'WS',
  'Other',
]

const TYPE_CATEGORY: Partial<Record<ResourceType, Category>> = {
  Fetch: 'Fetch/XHR',
  XHR: 'Fetch/XHR',
  EventSource: 'Fetch/XHR',
  Script: 'JS',
  Stylesheet: 'CSS',
  Image: 'Img',
  Media: 'Media',
  Font: 'Font',
  Document: 'Doc',
  WebSocket: 'WS',
}

const TYPE_LABEL: Partial<Record<ResourceType, string>> = {
  Stylesheet: 'css',
  Image: 'img',
  Beacon: 'ping',
}

export function categoryOf(type: ResourceType): Category {
  return TYPE_CATEGORY[type] ?? 'Other'
}

export function typeLabel(type: ResourceType): string {
  return TYPE_LABEL[type] ?? type.toLowerCase()
}

// Last path segment plus query, like the Name column in Chrome.
export function nameOf(url: string): string {
  try {
    const parsed = new URL(url)
    const segment = parsed.pathname.split('/').filter(Boolean).pop()
    return segment ? decodeURIComponent(segment) + parsed.search : parsed.host + parsed.search
  } catch {
    return url
  }
}

export function isFailed(entry: NetworkEntry): boolean {
  return !!entry.failed || (entry.status ?? 0) >= 400
}

export function statusLabel(entry: NetworkEntry): string {
  if (entry.canceled) return '(canceled)'
  if (entry.failed) return '(failed)'
  if (entry.type === 'Beacon' && entry.finished) return '(queued)'
  if (entry.status === undefined) return '(pending)'
  return entry.status ? String(entry.status) : '–'
}

export function duration(entry: NetworkEntry): number | undefined {
  const end = entry.end ?? (entry.type === 'WebSocket' ? undefined : entry.responseTime)
  return end === undefined ? undefined : end - entry.start
}

export function timeLabel(entry: NetworkEntry): string {
  const ms = duration(entry)
  return ms === undefined ? (entry.finished ? '–' : 'pending') : formatDuration(ms)
}

export function parseQuery(url: string): Array<[string, string]> {
  try {
    return Array.from(new URL(url).searchParams.entries())
  } catch {
    return []
  }
}

export function parseForm(text: string): Array<[string, string]> | undefined {
  if (!/^[^\s{[<"]*=/.test(text)) return undefined
  try {
    return Array.from(new URLSearchParams(text).entries())
  } catch {
    return undefined
  }
}

export function parseJson(text: string): { value: unknown } | undefined {
  const trimmed = text.trim()
  if (!/^[[{"]/.test(trimmed) && !/^(true|false|null|-?\d)/.test(trimmed)) return undefined
  try {
    return { value: JSON.parse(trimmed) }
  } catch {
    return undefined
  }
}

function shellQuote(value: string): string {
  if (!/[^\x20-\x7e]|['!]/.test(value)) return `'${value}'`
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(
      /[!\x7f-\x9f]|[^ -\uffff]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    )
  return `$'${escaped}'`
}

const SKIPPED_HEADERS = new Set(['host', 'content-length', 'connection', 'accept-encoding'])

/**
 * Builds a bash `curl` command that repeats the request, like Chrome's "Copy as cURL (bash)".
 *
 * `-X` is added only when curl would not infer the method on its own, `Host`, `Content-Length`,
 * `Connection` and `Accept-Encoding` headers are left out, brackets and braces in the URL are
 * escaped so curl does not expand them, and values with quotes, `!` or non-ASCII characters use
 * `$'...'` quoting. Lines are joined with ` \` continuations.
 *
 * @param entry - The request to convert. Only its URL, method, request headers and inlined
 * `postData` are used, so a body larger than 64 KB is missing from the command.
 * @returns A multi-line shell command.
 *
 * @example
 * const network = await context.services.wait('network')
 * const last = network.list().at(-1)
 * if (last) await navigator.clipboard.writeText(toCurl(last))
 *
 * @see {@link toFetch}
 */
export function toCurl(entry: NetworkEntry): string {
  const glob = /[[\]{}]/.test(entry.url) ? '-g ' : ''
  const parts = [`curl ${glob}${shellQuote(entry.url)}`]
  const body = entry.postData
  const method = entry.method

  if (!(method === 'GET' && body === undefined) && !(method === 'POST' && body !== undefined)) {
    parts.push(`-X ${shellQuote(method)}`)
  }
  for (const [name, value] of Object.entries(entry.requestHeaders)) {
    if (!SKIPPED_HEADERS.has(name.toLowerCase()))
      // curl drops a header without a value unless it ends with a semicolon.
      parts.push(`-H ${shellQuote(value.trim() ? `${name}: ${value}` : `${name};`)}`)
  }
  if (body !== undefined) parts.push(`--data-raw ${shellQuote(body)}`)
  return parts.join(' \\\n  ')
}

/**
 * Builds a `fetch()` call that repeats the request, for pasting into a console.
 *
 * @param entry - The request to convert. Only its URL, method, request headers and inlined
 * `postData` are used, so a body larger than 64 KB is missing from the call.
 * @returns JavaScript source ending with `;`, with the init object pretty-printed as JSON.
 *
 * @see {@link toCurl}
 */
export function toFetch(entry: NetworkEntry): string {
  const init: Record<string, unknown> = { method: entry.method }
  if (Object.keys(entry.requestHeaders).length) init.headers = entry.requestHeaders
  if (entry.postData !== undefined) init.body = entry.postData
  return `fetch(${JSON.stringify(entry.url)}, ${JSON.stringify(init, null, 2)});`
}
