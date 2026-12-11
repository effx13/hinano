import type { NetworkEntry } from './store'

type Test = (entry: NetworkEntry) => boolean

const TOKENS = /-?\/(?:\\.|[^/\\\s])+\/(?=\s|$)|\S+/g
const UNITS: Record<string, number> = { k: 1e3, m: 1e6 }

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

const PROPERTIES: Record<string, (entry: NetworkEntry, value: string) => boolean> = {
  domain(entry, value) {
    const host = hostOf(entry.url)
    return value.startsWith('*') ? host.endsWith(value.slice(1)) : host === value
  },
  'has-response-header': (entry, value) => value in (entry.responseHeaders ?? {}),
  is: (entry, value) =>
    value === 'running' ? !entry.finished : value === 'from-cache' && !!entry.cached,
  'larger-than': (entry, value) =>
    (entry.size ?? 0) >= parseFloat(value) * (UNITS[value.slice(-1)] ?? 1),
  method: (entry, value) => entry.method.toLowerCase() === value,
  'mime-type': (entry, value) => entry.mimeType === value,
  'status-code': (entry, value) => String(entry.status) === value,
}

function parseToken(token: string): Test {
  if (token.length > 2 && token.startsWith('/') && token.endsWith('/')) {
    try {
      const pattern = new RegExp(token.slice(1, -1), 'i')
      return (entry) => pattern.test(entry.url)
    } catch {}
  }

  const text = token.toLowerCase()
  const colon = text.indexOf(':')
  const key = text.slice(0, colon)
  const value = text.slice(colon + 1)
  if (colon > 0 && Object.prototype.hasOwnProperty.call(PROPERTIES, key)) {
    return (entry) => !value || PROPERTIES[key]!(entry, value)
  }

  return (entry) =>
    `${entry.url} ${entry.name}`.toLowerCase().includes(text) ||
    entry.method.toLowerCase() === text ||
    String(entry.status) === text
}

/**
 * Turns the text of the filter field into a predicate, with the syntax of the Network panel in
 * Chrome DevTools: terms separated by spaces that must all match, `/regular expressions/`,
 * properties such as `method:POST` or `larger-than:10k`, and `-` in front of any of them to
 * leave its matches out. Plain text matches the URL, or a whole method or status code.
 *
 * @param query - The filter text. Empty text matches every request.
 * @returns Whether a request passes the filter.
 *
 * @example
 * entries.filter(parseFilter('api -status-code:200 /v[12]/'))
 */
export function parseFilter(query: string): Test {
  const tests = (query.match(TOKENS) ?? []).map((token): Test => {
    const negative = token.length > 1 && token.startsWith('-')
    const test = parseToken(negative ? token.slice(1) : token)
    return negative ? (entry) => !test(entry) : test
  })
  return (entry) => tests.every((test) => test(entry))
}
