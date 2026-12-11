/**
 * The kinds of page problems the Issues panel collects, in the order it lists them.
 *
 * - `csp`: Content Security Policy violations, enforced or report-only.
 * - `mixed-content`: `http:` resources requested by an `https:` page.
 * - `resource`: elements whose `src` or `href` failed to load.
 * - `deprecation`: uses of deprecated APIs reported by the browser.
 * - `permissions`: uses of a feature the page's or frame's permissions policy forbids.
 * - `intervention`: requests the browser refused or changed, such as a blocked `alert()`.
 * - `improvement`: markup that keeps features such as autofill from working, see
 *   `auditDocument`.
 */
export type IssueKind =
  | 'csp'
  | 'mixed-content'
  | 'resource'
  | 'permissions'
  | 'deprecation'
  | 'intervention'
  | 'improvement'

/** One problem, before deduplication. Only `kind` and `title` are always set. */
export interface Issue {
  kind: IssueKind
  /** One-line summary shown in the list. */
  title: string
  message?: string
  /** The blocked URI for CSP, the resource URL otherwise. */
  url?: string
  /** Script or document where the problem happened. */
  source?: string
  line?: number
  column?: number
  /** The CSP directive that was violated, such as `script-src-elem`. */
  directive?: string
  /** `enforce` or `report` (report-only policies). */
  disposition?: string
  /** The first characters of the blocked inline script or style. */
  sample?: string
  /** Tag name of the element for failed resources, start tags for improvements. */
  element?: string
  /** How many elements have the problem, where that is known at once. */
  count?: number
  /** Browser report id of a deprecation or intervention. */
  id?: string
  /** When a deprecated API is expected to be removed. */
  removal?: string
}

/** A deduplicated {@link Issue} with how often and when it happened. */
export interface IssueEntry extends Issue {
  key: string
  count: number
  /** `Date.now()` when first and last seen. */
  first: number
  last: number
}

/** All entries of one kind. */
export interface IssueGroup {
  kind: IssueKind
  label: string
  issues: IssueEntry[]
  /** Sum of the entries' counts. */
  count: number
}

/** Section headings for each {@link IssueKind}. */
export const KIND_LABELS: Record<IssueKind, string> = {
  csp: 'Content Security Policy',
  'mixed-content': 'Mixed content',
  resource: 'Failed resources',
  permissions: 'Permissions policy',
  deprecation: 'Deprecations',
  intervention: 'Interventions',
  improvement: 'Improvements',
}

const MAX_TEXT = 1000
const MAX_INLINE_URL = 64

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max)}…` : value

const text = (value: unknown) =>
  typeof value === 'string' && value ? clip(value, MAX_TEXT) : undefined

/**
 * Shortens a URL for display and storage. `data:` and `blob:` URLs, which can carry a whole
 * file, are cut to their first 64 characters; any other URL to 1000. Cut values end in `…`.
 *
 * @param url - The URL, or anything else.
 * @returns The shortened URL, or `undefined` when `url` is not a non-empty string.
 *
 * @example
 * shortUrl(`data:image/png;base64,${'A'.repeat(5000)}`).length // 65
 */
export function shortUrl(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url) return undefined
  return clip(url, /^(data|blob):/i.test(url) ? MAX_INLINE_URL : MAX_TEXT)
}

const LOOPBACK =
  /^http:\/\/([^/?#]*@)?(([^/?#:@]+\.)?localhost|127(\.\d+){3}|\[::1\])(:\d*)?([/?#]|$)/i

/**
 * Whether an `https:` page requesting this URL makes mixed content: an `http:` URL, except
 * loopback addresses, which browsers treat as secure (`localhost`, `*.localhost`,
 * `127.0.0.0/8` and `[::1]`).
 *
 * @param url - The resource URL.
 * @returns `true` for insecure `http:` URLs.
 *
 * @example
 * isInsecureUrl('http://cdn.example.com/a.js') // true
 * isInsecureUrl('http://localhost:3000/a.js') // false
 */
export function isInsecureUrl(url: string): boolean {
  return /^http:/i.test(url) && !LOOPBACK.test(url)
}
const position = (value: unknown) => (typeof value === 'number' && value > 0 ? value : undefined)

/** The fields shared by `SecurityPolicyViolationEvent` and a `csp-violation` report body. */
export interface CspViolation {
  blockedURI?: string
  blockedURL?: string
  effectiveDirective?: string
  violatedDirective?: string
  sourceFile?: string | null
  lineNumber?: number | null
  columnNumber?: number | null
  disposition?: string
  sample?: string | null
}

/**
 * Turns a `securitypolicyviolation` event or a `csp-violation` report body into an issue.
 * Both give the same result for the same violation, so they deduplicate. Long values are
 * cut: `data:` and `blob:` blocked URIs as in {@link shortUrl}, other strings at 1000
 * characters.
 */
export function fromViolation(violation: CspViolation): Issue {
  const directive = text(violation.effectiveDirective) || text(violation.violatedDirective)
  const url = shortUrl(violation.blockedURI) || shortUrl(violation.blockedURL)
  const reportOnly = violation.disposition === 'report'
  return {
    kind: 'csp',
    title: `${reportOnly ? '[Report only] ' : ''}${directive || 'CSP'} blocked ${url || 'a resource'}`,
    url,
    directive,
    disposition: text(violation.disposition),
    source: shortUrl(violation.sourceFile),
    line: position(violation.lineNumber),
    column: position(violation.columnNumber),
    sample: text(violation.sample),
  }
}

interface ReportLike {
  type?: string
  body?: object | null
}

interface MessageBody {
  id?: string
  featureId?: string
  message?: string
  sourceFile?: string | null
  lineNumber?: number | null
  columnNumber?: number | null
  anticipatedRemoval?: Date | string | null
}

/**
 * Turns a `ReportingObserver` report into an issue.
 *
 * @returns `undefined` for report types other than `deprecation`, `intervention`,
 * `csp-violation` and `permissions-policy-violation`.
 */
export function fromReport(report: ReportLike): Issue | undefined {
  const body = (report.body || {}) as MessageBody & CspViolation
  if (report.type === 'csp-violation') return fromViolation(body)
  const { type } = report
  const permissions = type === 'permissions-policy-violation'
  if (!permissions && type !== 'deprecation' && type !== 'intervention') return undefined
  const removal = body.anticipatedRemoval
  const id = text(body.id) || text(body.featureId)
  return {
    kind: permissions ? 'permissions' : type,
    title: text(body.message) || id || type,
    id,
    disposition: permissions ? text(body.disposition) : undefined,
    source: shortUrl(body.sourceFile),
    line: position(body.lineNumber),
    column: position(body.columnNumber),
    removal: removal ? new Date(removal).toDateString() : undefined,
  }
}

/**
 * Turns the target of a failed load (`error` event on an `<img>`, `<script>`, `<link>`,
 * `<video>`, `<source>`…) into an issue. On an `https:` page an `http:` URL counts as mixed
 * content, unless it is a loopback address (see {@link isInsecureUrl}). The URL is shortened
 * as in {@link shortUrl}. The message names the HTTP status where the browser tells it.
 *
 * @param target - The element the `error` event fired on.
 * @param secure - Whether the page is served over `https:`.
 * @returns `undefined` when the element has no URL.
 */
export function fromResourceError(target: Element, secure: boolean): Issue | undefined {
  const element = target as Partial<HTMLImageElement & HTMLLinkElement>
  const full = [element.currentSrc, element.src, element.href].find(
    (value) => typeof value === 'string' && value,
  )
  const url = shortUrl(full)
  if (!url) return undefined
  const tag = target.localName
  const [entry] = performance.getEntriesByName(full!, 'resource').slice(-1)
  const status = (entry as { responseStatus?: number } | undefined)?.responseStatus
  const mixed = secure && isInsecureUrl(url)
  return {
    kind: mixed ? 'mixed-content' : 'resource',
    title: `<${tag}> ${url}`,
    message: mixed
      ? 'This HTTPS page requested the resource over insecure HTTP, and it failed to load or was blocked.'
      : `The resource failed to load${status ? ` (HTTP status ${status})` : ''}.`,
    url,
    element: tag,
  }
}

/**
 * Turns a resource timing entry into a mixed content issue when an `https:` page loaded it
 * over `http:` from anything but a loopback address (see {@link isInsecureUrl}).
 *
 * @returns `undefined` for anything else.
 */
export function fromResourceEntry(
  entry: { name: string; initiatorType?: string },
  secure: boolean,
): Issue | undefined {
  if (!secure || !isInsecureUrl(entry.name)) return undefined
  const type = entry.initiatorType || 'resource'
  const url = shortUrl(entry.name)
  return {
    kind: 'mixed-content',
    title: `${type} ${url}`,
    message: 'This HTTPS page loaded the resource over insecure HTTP.',
    url,
    element: type,
  }
}

/** Formats a source location as `url:line:column`, leaving out what is unknown. */
export function formatSource(issue: Issue): string | undefined {
  if (!issue.source) return undefined
  return [issue.source, issue.line, issue.line && issue.column].filter(Boolean).join(':')
}

/** Identity of an issue for deduplication: everything except the message text. */
export function keyOf(issue: Issue): string {
  const { kind, title, url, source, line, column, directive, disposition } = issue
  return [kind, title, url, source, line, column, directive, disposition].join('\n')
}

/**
 * A bounded, deduplicating list of issues, made by {@link createIssueStore}.
 */
export interface IssueStore {
  /**
   * Records an issue. An identical one already listed has its count and last-seen time
   * updated instead. An issue with a `count` of its own raises the entry's count to it.
   *
   * @param origin - Where the issue came from, such as `event` or `report`. The same problem
   * seen by two origins is counted once per occurrence (the larger of the counts), so a CSP
   * violation reported both as an event and as a report is not doubled.
   * @param time - `Date.now()` of the occurrence, for issues replayed after the fact.
   * Defaults to the current time.
   * @returns `true` when the list changed.
   */
  add(issue: Issue, origin?: string, time?: number): boolean
  /** Entries in the order they were first seen. Entry objects are kept and updated in place. */
  list(): IssueEntry[]
  /** Number of distinct entries. */
  size(): number
  /** Removes every entry, or only those of one kind. */
  clear(kind?: IssueKind): void
}

/**
 * Creates an {@link IssueStore}.
 *
 * @param limit - Most distinct issues kept; the oldest are dropped first. Defaults to `300`.
 * @param now - Clock, for tests.
 */
export function createIssueStore(limit = 300, now: () => number = Date.now): IssueStore {
  const entries = new Map<string, IssueEntry & { origins: Record<string, number> }>()
  return {
    add(issue, origin = 'event', time = now()) {
      const key = keyOf(issue)
      let entry = entries.get(key)
      if (!entry) {
        entry = { ...issue, key, count: 0, first: time, last: time, origins: {} }
        entries.set(key, entry)
        if (entries.size > limit) entries.delete(entries.keys().next().value!)
      }
      const seen = issue.count ?? (entry.origins[origin] ?? 0) + 1
      entry.origins[origin] = seen
      if (seen <= entry.count) return false
      entry.count = seen
      entry.last = time
      entry.element = issue.element
      return true
    },
    list: () => Array.from(entries.values()),
    size: () => entries.size,
    clear(kind) {
      entries.forEach((entry) => kind === (kind && entry.kind) && entries.delete(entry.key))
    },
  }
}

/**
 * Groups entries by kind, in {@link IssueKind} order, leaving out empty kinds.
 */
export function groupIssues(entries: readonly IssueEntry[]): IssueGroup[] {
  return (Object.keys(KIND_LABELS) as IssueKind[])
    .map((kind) => {
      const issues = entries.filter((entry) => entry.kind === kind)
      return {
        kind,
        label: KIND_LABELS[kind],
        issues,
        count: issues.reduce((sum, entry) => sum + entry.count, 0),
      }
    })
    .filter((group) => group.issues.length)
}

/**
 * Wraps `fn` so that calls within `ms` of each other run it once, at the end of the window.
 * Unlike a debounce it still runs regularly while calls keep coming.
 *
 * @returns The wrapper, with `cancel()` to drop a pending call.
 */
export function throttle(fn: () => void, ms: number): (() => void) & { cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = () => {
    timer = undefined
    fn()
  }
  return Object.assign(
    () => {
      timer ??= setTimeout(run, ms)
    },
    {
      cancel() {
        clearTimeout(timer)
        timer = undefined
      },
    },
  )
}
