import type { ConditionRule, ConditionSettings, PresetId } from './settings'
import { presetThrottle, throttleOf } from './settings'

export interface RequestDetails {
  url: string
  method: string
  /** Size of the request body in bytes, when it is known up front. */
  size: number
}

export interface Reply {
  status: number
  contentType: string
  body: string
}

/** What to do with one request. */
export interface Plan {
  rule?: ConditionRule
  /** Fail with a network error, named as Chrome names it. */
  error?: string
  /** Answer without sending the request. */
  reply?: Reply
  /** Shortest time until the response, in milliseconds. */
  hold: number
  /** Preset whose download speed replaces the one that applies to all requests. */
  preset?: PresetId
}

interface UrlPattern {
  hasRegExpGroups?: boolean
  test(url: string): boolean
}

const compiled = new Map<string, UrlPattern | undefined>()

function urlPattern(text: string): UrlPattern | undefined {
  if (!text.includes('://')) return undefined
  if (!compiled.has(text)) {
    const { URLPattern } = globalThis as { URLPattern?: new (input: string) => UrlPattern }
    let pattern: UrlPattern | undefined
    try {
      pattern = URLPattern && new URLPattern(text)
    } catch {}
    if (compiled.size > 200) compiled.clear()
    compiled.set(text, pattern?.hasRegExpGroups ? undefined : pattern)
  }
  return compiled.get(text)
}

/**
 * Whether `pattern` occurs in `url`, ignoring case, with `*` matching any characters. A pattern
 * with a protocol, such as `*://*.example.com/*`, also matches with URL Pattern syntax.
 */
export function matchesUrl(pattern: string, url: string): boolean {
  const parts = pattern.trim().toLowerCase().split('*')
  if (parts.length === 1 && !parts[0]) return false
  const text = url.toLowerCase()
  let from = 0
  for (const part of parts) {
    const at = text.indexOf(part, from)
    if (at < 0) return !!urlPattern(pattern.trim())?.test(url)
    from = at + part.length
  }
  return true
}

export function findRule(
  rules: readonly ConditionRule[],
  request: Pick<RequestDetails, 'url' | 'method'>,
): ConditionRule | undefined {
  return rules.find(
    (rule) =>
      rule.enabled &&
      (!rule.method || rule.method === request.method) &&
      matchesUrl(rule.pattern, request.url),
  )
}

const LOCAL = /^(data|blob|about):/i

/** Decides what happens to a request, or returns `undefined` to leave it alone. */
export function decide(
  settings: ConditionSettings,
  request: RequestDetails,
  random: () => number = Math.random,
): Plan | undefined {
  if (!settings.enabled || LOCAL.test(request.url)) return undefined
  if (settings.preset === 'offline') return { error: 'net::ERR_INTERNET_DISCONNECTED', hold: 0 }

  const rule = findRule(settings.rules, request)
  const preset = rule?.action === 'throttle' ? rule.preset : undefined
  const throttle = preset ? presetThrottle(preset) : throttleOf(settings)
  if (rule?.action === 'block') return { rule, error: 'net::ERR_BLOCKED_BY_CLIENT', hold: 0 }

  const upload = throttle.upload ? (request.size * 8) / throttle.upload : 0
  const hold = throttle.latency + upload
  if (rule?.action === 'fail') {
    return { rule, reply: { status: rule.status, contentType: '', body: '' }, hold }
  }
  if (rule?.action === 'mock') {
    const { status, contentType, body } = rule
    return { rule, reply: { status, contentType, body }, hold }
  }
  if (throttle.failure && random() * 100 < throttle.failure) {
    return { rule, error: 'net::ERR_FAILED', hold }
  }
  if (preset) return { rule, preset, hold }
  if (rule) return { rule, hold: Math.max(hold, rule.delay) }
  return hold || throttle.download ? { hold } : undefined
}

/** Size of a request body in bytes, or `0` when it cannot be known without reading it. */
export function bodySize(body: unknown): number {
  if (typeof body === 'string') return new Blob([body]).size
  if (typeof URLSearchParams === 'function' && body instanceof URLSearchParams) {
    return body.toString().length
  }
  const { size, byteLength } = (body ?? {}) as { size?: unknown; byteLength?: unknown }
  if (typeof byteLength === 'number') return byteLength
  return typeof size === 'number' ? size : 0
}
