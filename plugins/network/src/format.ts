import type { ResourceType } from '@noah/protocol'
import type { NetworkEntry } from './store'

export type Category =
  | 'all'
  | 'fetch'
  | 'js'
  | 'css'
  | 'img'
  | 'media'
  | 'font'
  | 'doc'
  | 'ws'
  | 'other'

export const CATEGORIES: ReadonlyArray<{ id: Category; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'fetch', label: 'Fetch/XHR' },
  { id: 'js', label: 'JS' },
  { id: 'css', label: 'CSS' },
  { id: 'img', label: 'Img' },
  { id: 'media', label: 'Media' },
  { id: 'font', label: 'Font' },
  { id: 'doc', label: 'Doc' },
  { id: 'ws', label: 'WS' },
  { id: 'other', label: 'Other' },
]

const TYPE_CATEGORY: Partial<Record<ResourceType, Category>> = {
  Fetch: 'fetch',
  XHR: 'fetch',
  EventSource: 'fetch',
  Script: 'js',
  Stylesheet: 'css',
  Image: 'img',
  Media: 'media',
  Font: 'font',
  Document: 'doc',
  WebSocket: 'ws',
}

const TYPE_LABEL: Partial<Record<ResourceType, string>> = {
  Fetch: 'fetch',
  XHR: 'xhr',
  EventSource: 'eventsource',
  Script: 'script',
  Stylesheet: 'css',
  Image: 'img',
  Media: 'media',
  Font: 'font',
  Document: 'document',
  WebSocket: 'websocket',
  Beacon: 'ping',
}

export function categoryOf(type: ResourceType): Category {
  return TYPE_CATEGORY[type] ?? 'other'
}

export function typeLabel(type: ResourceType): string {
  return TYPE_LABEL[type] ?? 'other'
}

/** Last path segment plus query, like the Name column in Chrome. */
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
  if (!/[^\x20-\x7e]|'/.test(value)) return `'${value}'`
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
  return `$'${escaped}'`
}

const SKIPPED_HEADERS = new Set(['host', 'content-length', 'connection'])

/** Builds a `curl` command for the request, in the style of Chrome's "Copy as cURL (bash)". */
export function toCurl(entry: NetworkEntry): string {
  const parts = [`curl ${shellQuote(entry.url)}`]
  const body = entry.postData
  const method = entry.method

  if (!(method === 'GET' && body === undefined) && !(method === 'POST' && body !== undefined)) {
    parts.push(`-X ${shellQuote(method)}`)
  }
  for (const [name, value] of Object.entries(entry.requestHeaders)) {
    if (!SKIPPED_HEADERS.has(name.toLowerCase()))
      parts.push(`-H ${shellQuote(`${name}: ${value}`)}`)
  }
  if (body !== undefined) parts.push(`--data-raw ${shellQuote(body)}`)
  return parts.join(' \\\n  ')
}

/** Builds a `fetch()` call for the request. */
export function toFetch(entry: NetworkEntry): string {
  const init: Record<string, unknown> = { method: entry.method }
  if (Object.keys(entry.requestHeaders).length) init.headers = entry.requestHeaders
  if (entry.postData !== undefined) init.body = entry.postData
  return `fetch(${JSON.stringify(entry.url)}, ${JSON.stringify(init, null, 2)});`
}
