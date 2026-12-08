/**
 * The kinds of page problems the Issues panel collects, in the order it lists them.
 *
 * - `csp`: Content Security Policy violations, enforced or report-only.
 * - `mixed-content`: `http:` resources requested by an `https:` page.
 * - `resource`: elements whose `src` or `href` failed to load.
 * - `deprecation`: uses of deprecated APIs reported by the browser.
 * - `intervention`: requests the browser refused or changed, such as a blocked `alert()`.
 */
export type IssueKind = 'csp' | 'mixed-content' | 'resource' | 'deprecation' | 'intervention'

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
  /** Tag name of the element, for failed resources. */
  element?: string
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
  deprecation: 'Deprecations',
  intervention: 'Interventions',
}

const KIND_ORDER = Object.keys(KIND_LABELS) as IssueKind[]

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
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
 * Both give the same result for the same violation, so they deduplicate.
 */
export function fromViolation(violation: CspViolation): Issue {
  const directive = text(violation.effectiveDirective) ?? text(violation.violatedDirective)
  const url = text(violation.blockedURI) ?? text(violation.blockedURL)
  const reportOnly = violation.disposition === 'report'
  return {
    kind: 'csp',
    title: `${reportOnly ? '[Report only] ' : ''}${directive ?? 'CSP'} blocked ${url ?? 'a resource'}`,
    url,
    directive,
    disposition: text(violation.disposition),
    source: text(violation.sourceFile),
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
  message?: string
  sourceFile?: string | null
  lineNumber?: number | null
  columnNumber?: number | null
  anticipatedRemoval?: Date | string | null
}

/**
 * Turns a `ReportingObserver` report into an issue.
 *
 * @returns `undefined` for report types other than `deprecation`, `intervention` and
 * `csp-violation`.
 */
export function fromReport(report: ReportLike): Issue | undefined {
  const body = (report.body ?? {}) as MessageBody & CspViolation
  if (report.type === 'csp-violation') return fromViolation(body)
  if (report.type !== 'deprecation' && report.type !== 'intervention') return undefined
  const removal = body.anticipatedRemoval
  return {
    kind: report.type,
    title: text(body.message) ?? text(body.id) ?? report.type,
    id: text(body.id),
    source: text(body.sourceFile),
    line: position(body.lineNumber),
    column: position(body.columnNumber),
    removal: removal ? new Date(removal).toDateString() : undefined,
  }
}

/**
 * Turns the target of a failed load (`error` event on an `<img>`, `<script>`, `<link>`,
 * `<video>`, `<source>`…) into an issue. On an `https:` page an `http:` URL counts as mixed
 * content.
 *
 * @param target - The element the `error` event fired on.
 * @param secure - Whether the page is served over `https:`.
 * @returns `undefined` when the element has no URL.
 */
export function fromResourceError(target: Element, secure: boolean): Issue | undefined {
  const element = target as Partial<HTMLImageElement & HTMLLinkElement>
  const url = text(element.currentSrc) ?? text(element.src) ?? text(element.href)
  if (!url) return undefined
  const tag = target.localName
  const mixed = secure && url.startsWith('http:')
  return {
    kind: mixed ? 'mixed-content' : 'resource',
    title: `<${tag}> ${url}`,
    message: mixed
      ? 'This HTTPS page requested the resource over insecure HTTP, and it failed to load or was blocked.'
      : 'The resource failed to load.',
    url,
    element: tag,
  }
}

/**
 * Turns a resource timing entry into a mixed content issue when an `https:` page loaded it
 * over `http:`.
 *
 * @returns `undefined` for anything else.
 */
export function fromResourceEntry(
  entry: { name: string; initiatorType?: string },
  secure: boolean,
): Issue | undefined {
  if (!secure || !entry.name.startsWith('http:')) return undefined
  const type = entry.initiatorType || 'resource'
  return {
    kind: 'mixed-content',
    title: `${type} ${entry.name}`,
    message: 'This HTTPS page loaded the resource over insecure HTTP.',
    url: entry.name,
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
   * updated instead.
   *
   * @param origin - Where the issue came from, such as `event` or `report`. The same problem
   * seen by two origins is counted once per occurrence (the larger of the counts), so a CSP
   * violation reported both as an event and as a report is not doubled.
   * @returns `true` when the list changed.
   */
  add(issue: Issue, origin?: string): boolean
  /** Entries in the order they were first seen. Entry objects are kept and updated in place. */
  list(): IssueEntry[]
  /** Number of distinct entries. */
  size(): number
  clear(): void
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
    add(issue, origin = 'event') {
      const key = keyOf(issue)
      const time = now()
      let entry = entries.get(key)
      if (!entry) {
        entry = { ...issue, key, count: 0, first: time, last: time, origins: {} }
        entries.set(key, entry)
        if (entries.size > limit) entries.delete(entries.keys().next().value!)
      }
      const seen = (entry.origins[origin] ?? 0) + 1
      entry.origins[origin] = seen
      if (seen <= entry.count) return false
      entry.count = seen
      entry.last = time
      return true
    },
    list: () => Array.from(entries.values()),
    size: () => entries.size,
    clear: () => entries.clear(),
  }
}

/**
 * Groups entries by kind, in {@link IssueKind} order, leaving out empty kinds.
 */
export function groupIssues(entries: readonly IssueEntry[]): IssueGroup[] {
  return KIND_ORDER.map((kind) => {
    const issues = entries.filter((entry) => entry.kind === kind)
    return {
      kind,
      label: KIND_LABELS[kind],
      issues,
      count: issues.reduce((sum, entry) => sum + entry.count, 0),
    }
  }).filter((group) => group.issues.length)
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
