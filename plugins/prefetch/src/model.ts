/** What asked for a prefetch. `fetch` is a request whose headers say it is a prefetch. */
export type PrefetchKind =
  | 'prefetch'
  | 'preload'
  | 'modulepreload'
  | 'prerender'
  | 'dns-prefetch'
  | 'preconnect'
  | 'speculative prefetch'
  | 'speculative prerender'
  | 'fetch'

/** A prefetch the page declared or sent. */
export interface Hint {
  /** Identifies the hint: its kind and URL. */
  key: string
  kind: PrefetchKind
  /** The absolute URL, or the origin for `dns-prefetch` and `preconnect`. Empty for a rule. */
  url: string
  /** What a speculation rule without a URL list matches. */
  rule?: string
  /** How soon a speculation rule acts on a link: `immediate` to `conservative`. */
  eagerness?: string
  /** The `as` attribute of a preload. */
  as?: string
  /** A font preload without `crossorigin`. */
  needsCors?: boolean
  /** How many elements on the current page declare it. */
  count: number
  /** When it was first seen, in epoch milliseconds. */
  time: number
  /** Path of the page that declared it. */
  page: string
  /** Whether the current page declared it. */
  here: boolean
  /** Whether a response or resource timing entry was seen for it. */
  loaded?: boolean
  /** Bytes transferred, when the browser exposes them. */
  size?: number
  /** The size is hidden: a cross-origin response without `Timing-Allow-Origin`. */
  hidden?: boolean
  cached?: boolean
  duration?: number
  failed?: boolean
  /** HTTP status of the response, when known. */
  status?: number
  used?: boolean
}

/** The state shown next to a prefetch. */
export type HintState =
  | 'used'
  | 'ready'
  | 'unused'
  | 'pending'
  | 'failed'
  | 'declared'
  | 'unknown'
  | 'unsupported'

/** How a link on the page relates to the prefetches. */
export type LinkStatus = 'used' | 'prefetched' | 'candidate' | 'touched' | 'none'

/** A URL the tab showed. */
export interface Visit {
  url: string
  time: number
}

/** The parts of a resource timing entry that are kept. */
export interface Timing {
  initiator: string
  transfer: number
  decoded: number
  duration: number
  status: number
}

/** A condition of a document speculation rule. */
export interface RuleCondition {
  and?: RuleCondition[]
  or?: RuleCondition[]
  not?: RuleCondition
  href_matches?: unknown
  selector_matches?: string | string[]
}

/** A speculation rule, parsed. */
export interface Rule {
  kind: 'speculative prefetch' | 'speculative prerender'
  urls: string[]
  where?: RuleCondition
  eagerness: string
}

/** A `<script type="speculationrules">`, parsed. */
export interface RuleSet {
  rules: Rule[]
  /** What makes the browser ignore the script, or rules in it. */
  errors: string[]
}

const LINK_KINDS: ReadonlySet<string> = new Set([
  'prefetch',
  'preload',
  'modulepreload',
  'prerender',
  'dns-prefetch',
  'preconnect',
])
const SETTLE_MS = 3000

export const isConnect = (kind: PrefetchKind) => kind === 'dns-prefetch' || kind === 'preconnect'
export const isPreload = (kind: PrefetchKind) => kind === 'preload' || kind === 'modulepreload'
export const isSpeculation = (kind: PrefetchKind) => kind.startsWith('speculative')

/**
 * Picks the prefetch kinds out of a link's `rel` attribute.
 *
 * @param rel - The `rel` value, which may hold several tokens.
 */
export function linkKinds(rel: string): PrefetchKind[] {
  return rel
    .toLowerCase()
    .split(/\s+/)
    .filter((item) => LINK_KINDS.has(item)) as PrefetchKind[]
}

/**
 * Reduces a URL to the page it leads to, so that a prefetch, a link and a visit can be
 * compared: no hash, no trailing slash, no Next.js `_rsc` parameter, and the page path in
 * place of a Next.js data URL.
 */
export function pageOf(url: string): string {
  let page = pageCache.get(url)
  if (page === undefined) {
    if (pageCache.size >= 2000) pageCache.clear()
    pageCache.set(url, (page = computePage(url)))
  }
  return page
}

const pageCache = new Map<string, string>()

function computePage(url: string): string {
  try {
    const parsed = new URL(url)
    const params = parsed.search
      .slice(1)
      .split('&')
      .filter((item) => item && !/^_rsc(=|$)/.test(item))
    const path = parsed.pathname
      .replace(/^(.*)\/_next\/data\/[^/]+\/(.*)\.json$/, (_, base, page) =>
        page === 'index' ? `${base}/` : `${base}/${page}`,
      )
      .replace(/\/+$/, '')
    return `${parsed.origin}${path}${params.length ? `?${params.join('&')}` : ''}`
  } catch {
    return url
  }
}

/** Whether request headers mark a `fetch` as a prefetch, as Next.js and others do. */
export function isPrefetchRequest(headers: Record<string, string>): boolean {
  return Object.keys(headers).some((key) => {
    const name = key.toLowerCase()
    if (/^(sec-|x-)?purpose$|^x-moz$/.test(name)) return /prefetch/i.test(String(headers[key]))
    return /(^|-)prefetch$/.test(name)
  })
}

const ACTIONS = {
  prefetch: 'prefetch',
  prerender: 'prerender',
  prerender_until_script: 'prerender',
}
const EAGERNESS = ['immediate', 'eager', 'moderate', 'conservative']
const CONDITIONS = ['and', 'or', 'not', 'href_matches', 'selector_matches']

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && !!value && !Array.isArray(value)

function conditionError(where: unknown): string | undefined {
  if (!isObject(where)) return '"where" is not an object'
  const keys = Object.keys(where).filter((key) => key !== 'relative_to')
  if (keys.length !== 1 || !CONDITIONS.includes(keys[0]!)) {
    return `"where" needs exactly one of ${CONDITIONS.join(', ')}`
  }
  const { and, or, not } = where
  if (not !== undefined) return conditionError(not)
  const items = and ?? or
  if (items === undefined) return undefined
  if (!Array.isArray(items)) return `"${keys[0]}" is not a list`
  return items.map(conditionError).find(Boolean)
}

/**
 * Parses the text of a `<script type="speculationrules">`.
 *
 * @param text - The JSON text.
 * @param base - URL that relative URLs are resolved against.
 * @returns The valid rules, and what is wrong with the others.
 */
export function parseRules(text: string, base: string): RuleSet {
  const rules: Rule[] = []
  const errors: string[] = []
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return { rules, errors: [`The script is not valid JSON: ${(error as Error).message}`] }
  }
  if (!isObject(json)) return { rules, errors: ['The script is not a JSON object'] }
  for (const [name, action] of Object.entries(ACTIONS)) {
    const items = json[name] ?? []
    if (!Array.isArray(items)) {
      errors.push(`"${name}" is not a list`)
      continue
    }
    items.forEach((item: unknown, index): void => {
      const fail = (reason: string): void => {
        errors.push(`"${name}" rule ${index + 1}: ${reason}`)
      }
      if (!isObject(item)) return fail('not an object')
      const { source } = item
      const isList = 'urls' in item
      const hasWhere = 'where' in item
      const valid = isList
        ? !hasWhere && source !== 'document'
        : source !== 'list' && (hasWhere || source === 'document')
      if (!valid) return fail('needs either "urls" or "where"')
      if (isList && !Array.isArray(item.urls)) return fail('"urls" is not a list')
      const eagerness = item.eagerness ?? (isList ? 'immediate' : 'conservative')
      if (typeof eagerness !== 'string' || !EAGERNESS.includes(eagerness)) {
        return fail(`"eagerness" must be one of ${EAGERNESS.join(', ')}`)
      }
      const where = isList ? undefined : ((item.where ?? { and: [] }) as RuleCondition)
      const wrong = where && conditionError(where)
      if (wrong) return fail(wrong)
      const urls = isList
        ? (item.urls as unknown[]).flatMap((url) => {
            try {
              return [new URL(String(url), base).href]
            } catch {
              return []
            }
          })
        : []
      rules.push({ kind: `speculative ${action}` as Rule['kind'], urls, where, eagerness })
    })
  }
  return { rules, errors }
}

interface Pattern {
  test(url: string): boolean
}

const matchers = new WeakMap<RuleCondition, { base: string; patterns: Pattern[] }>()

function patternsOf(where: RuleCondition, base: string): Pattern[] {
  const known = matchers.get(where)
  if (known?.base === base) return known.patterns
  const { URLPattern } = globalThis as {
    URLPattern?: new (input: unknown, base?: string) => Pattern
  }
  const patterns = list(where.href_matches).flatMap((item) => {
    try {
      if (!URLPattern) return []
      return typeof item === 'string'
        ? new URLPattern(item, base)
        : new URLPattern({ baseURL: base, ...(item as object) })
    } catch {
      return []
    }
  })
  matchers.set(where, { base, patterns })
  return patterns
}

const list = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value])

/**
 * Evaluates the `where` condition of a document rule for one link.
 *
 * @remarks `href_matches` needs `URLPattern`; without it such a condition never matches.
 */
export function matchesRule(where: RuleCondition, link: Element, href: string): boolean {
  if (where.and) return where.and.every((item) => matchesRule(item, link, href))
  if (where.or) return where.or.some((item) => matchesRule(item, link, href))
  if (where.not) return !matchesRule(where.not, link, href)
  try {
    if (where.selector_matches)
      return list(where.selector_matches).some((item) => link.matches(item))
    if (where.href_matches)
      return patternsOf(where, link.baseURI).some((pattern) => pattern.test(href))
  } catch {}
  return false
}

function describeRule(where: RuleCondition): string {
  if (where.and) return where.and.map(describeRule).join(' and ') || 'anything'
  if (where.or) return `(${where.or.map(describeRule).join(' or ')})`
  if (where.not) return `not ${describeRule(where.not)}`
  return list(where.href_matches ?? where.selector_matches)
    .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
    .join(', ')
}

/** The text that stands in for the URL of a document rule. */
export const ruleLabel = (where: RuleCondition) => `Links matching ${describeRule(where)}`

/** What is known about the page when hints are judged. */
export interface Evidence {
  timings: ReadonlyMap<string, readonly Timing[]>
  visits: readonly Visit[]
  /** URLs used by elements and stylesheets of the page. */
  urls: ReadonlySet<string>
  /** Origins that something was requested from. */
  origins: ReadonlySet<string>
}

const OWN = /^(link|other|early-hints)$/

/** Updates a hint's size, duration and use from what has been observed so far. */
export function applyEvidence(hint: Hint, evidence: Evidence): void {
  const timings = evidence.timings.get(hint.url) ?? []
  const own = hint.here
    ? (timings.find((item) => OWN.test(item.initiator)) ?? timings[0])
    : undefined
  if (own && hint.kind !== 'fetch' && !isConnect(hint.kind) && !isSpeculation(hint.kind)) {
    hint.loaded = true
    hint.duration = own.duration
    hint.status = own.status || undefined
    hint.failed = hint.failed || own.status >= 400
    hint.hidden = !own.transfer && !own.decoded && !own.status
    hint.cached = !own.transfer && own.decoded > 0
    hint.size = hint.hidden ? undefined : own.transfer
  }
  if (hint.used || !hint.url) return
  if (isConnect(hint.kind)) {
    hint.used = evidence.origins.has(hint.url)
    return
  }
  const requested =
    hint.kind !== 'fetch' &&
    (evidence.urls.has(hint.url) ||
      timings.some((item) => item !== own && !OWN.test(item.initiator)))
  hint.used =
    requested ||
    (!isPreload(hint.kind) &&
      evidence.visits.some(
        (visit) => visit.time >= hint.time && pageOf(visit.url) === pageOf(hint.url),
      ))
}

/** The situation hints are judged in. */
export interface Situation {
  /** Epoch milliseconds. */
  now: number
  /** When the page finished loading, in epoch milliseconds, or 0 while it loads. */
  loadedAt: number
  /** Kinds the browser ignores. */
  unsupported: ReadonlySet<PrefetchKind>
  /** Some stylesheets cannot be read, so fonts and images they use are unknown. */
  blindStyles?: boolean
}

const settled = (hint: Hint, situation: Situation) =>
  situation.loadedAt > 0 && situation.now - Math.max(situation.loadedAt, hint.time) > SETTLE_MS

/** Works out the state to show for a hint. */
export function stateOf(hint: Hint, situation: Situation): HintState {
  if (hint.failed) return 'failed'
  if (hint.used) return 'used'
  if (situation.unsupported.has(hint.kind)) return 'unsupported'
  if (isSpeculation(hint.kind)) return 'declared'
  if (isConnect(hint.kind)) return 'unused'
  if (!hint.loaded) return settled(hint, situation) || !hint.here ? 'unknown' : 'pending'
  if (hint.kind === 'modulepreload') return 'unknown'
  if (situation.blindStyles && (hint.as === 'font' || hint.as === 'image')) return 'unknown'
  return hint.here && !isPreload(hint.kind) ? 'ready' : 'unused'
}

/** Lists what is wrong with a hint, in sentences. */
export function warningsOf(hint: Hint, situation: Situation): string[] {
  const warnings: string[] = []
  if (hint.failed)
    warnings.push(
      hint.status ? `The request failed with status ${hint.status}.` : 'The request failed.',
    )
  if (hint.count > 1) warnings.push(`Declared ${hint.count} times.`)
  if (hint.kind === 'preload' && hint.here) {
    if (!hint.as) warnings.push('No "as" attribute, so the browser ignores it.')
    else if (hint.needsCors) warnings.push('No "crossorigin", so the font downloads twice.')
    if (stateOf(hint, situation) === 'unused' && settled(hint, situation))
      warnings.push('Not used within 3 seconds of loading.')
  }
  return warnings
}

/** Totals over all hints. */
export interface Summary {
  count: number
  transferred: number
  wasted: number
  hidden: number
}

/** Adds up the hints. Wasted bytes belong to hints that loaded and were not used so far. */
export function summarize(hints: readonly Hint[], situation: Situation): Summary {
  const total = { count: hints.length, transferred: 0, wasted: 0, hidden: 0 }
  for (const hint of hints) {
    total.transferred += hint.size ?? 0
    const state = stateOf(hint, situation)
    if (state === 'unused' || state === 'ready') total.wasted += hint.size ?? 0
    if (hint.hidden) total.hidden++
  }
  return total
}

/**
 * Indexes the pages that were prefetched.
 *
 * @returns Page URLs, see {@link pageOf}, mapped to whether one of them was used.
 */
export function prefetchedPages(
  hints: readonly Hint[],
  unsupported: ReadonlySet<PrefetchKind>,
): Map<string, boolean> {
  const pages = new Map<string, boolean>()
  for (const hint of hints) {
    if (!hint.url || hint.failed || isConnect(hint.kind) || isPreload(hint.kind)) continue
    if (unsupported.has(hint.kind) || (isSpeculation(hint.kind) && !hint.used)) continue
    const page = pageOf(hint.url)
    pages.set(page, pages.get(page) || !!hint.used)
  }
  return pages
}

/** Decides the status of a link from {@link prefetchedPages} and what is known about it. */
export function linkStatus(
  page: string,
  pages: ReadonlyMap<string, boolean>,
  known: { candidate: boolean; touched: boolean },
): LinkStatus {
  const used = pages.get(page)
  if (used) return 'used'
  if (used === false) return 'prefetched'
  if (known.candidate) return 'candidate'
  return known.touched ? 'touched' : 'none'
}
