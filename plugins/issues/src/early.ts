/** The `ReportingObserver` report types that become issues. */
export const REPORT_TYPES: string[] = [
  'deprecation',
  'intervention',
  'csp-violation',
  'permissions-policy-violation',
]

/**
 * A buffer of `securitypolicyviolation` and resource `error` events, which browsers do not
 * keep for late listeners. `hinano.js` starts one when it runs and publishes it as
 * `__HINANO_SHARED__.issues`, so the Issues panel lists these problems from page start.
 */
export interface EarlyIssues {
  /** The buffered events, oldest first. */
  events: Event[]
  /** Called after each event that passes the filter, also once the buffer is full. */
  notify?: () => void
  /**
   * Starts or stops listening. Stopping keeps the buffered events.
   *
   * @param on - `true` to listen, `false` to remove the listeners.
   */
  watch(on: boolean): void
}

/**
 * Creates an {@link EarlyIssues} buffer for the current document. It does not listen until
 * `watch(true)`.
 *
 * It listens in the capture phase on `document` for `securitypolicyviolation` and on `window`
 * for `error` events whose target is an element (failed loads, not script errors).
 *
 * @param limit - Most events kept; later ones are dropped but still reported to `notify`.
 * @returns The buffer.
 *
 * @example
 * const early = createEarlyIssues()
 * early.watch(true)
 * early.notify = () => console.log(early.events.length, 'events so far')
 */
export function createEarlyIssues(limit = 100): EarlyIssues {
  const keep = (event: Event) => {
    if (event.type === 'error' && (event.target as Node | null)?.nodeType !== 1) return
    if (early.events.length < limit) early.events.push(event)
    early.notify?.()
  }
  const early: EarlyIssues = {
    events: [],
    watch(on) {
      const method = on ? 'addEventListener' : 'removeEventListener'
      document[method]('securitypolicyviolation', keep, true)
      window[method]('error', keep, true)
    },
  }
  return early
}

/**
 * Waits for the first sign that the page has something for the Issues panel: an event in
 * `early`, a buffered or new report of one of the {@link REPORT_TYPES}, or, on an `https:`
 * page, a resource loaded over `http:`. It only detects; it keeps nothing.
 *
 * @param early - The event buffer to watch. Its `notify` is taken over until the wait ends.
 * @param found - Called once, possibly before this function returns.
 * @returns A function that stops waiting. Safe to call after `found` ran.
 *
 * @example
 * const stop = whenIssue(early, () => console.log('the page has issues'))
 */
export function whenIssue(early: EarlyIssues, found: () => void): () => void {
  const stops: Array<() => void> = [() => (early.notify = undefined)]
  const stop = () => stops.splice(0).forEach((item) => item())
  const hit = () => {
    if (!stops.length) return
    stop()
    found()
  }
  const observe = (create: () => { disconnect(): void }) => {
    try {
      const observer = create()
      stops.push(() => observer.disconnect())
    } catch {}
  }

  early.notify = hit
  observe(() => {
    const observer = new ReportingObserver(hit, { types: REPORT_TYPES, buffered: true })
    observer.observe()
    return observer
  })
  if (location.protocol === 'https:') {
    const insecure = (entries: PerformanceEntryList) =>
      entries.some((entry) => entry.name.startsWith('http:'))
    observe(() => {
      const observer = new PerformanceObserver((list) => {
        if (insecure(list.getEntries())) hit()
      })
      try {
        observer.observe({ type: 'resource', buffered: true })
      } catch {
        observer.observe({ entryTypes: ['resource'] })
        if (insecure(performance.getEntriesByType('resource'))) hit()
      }
      return observer
    })
  }
  if (early.events.length) hit()
  return stop
}
