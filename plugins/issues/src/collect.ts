import type { Issue } from './issues'
import { fromReport, fromResourceEntry, fromResourceError, fromViolation } from './issues'

const REPORT_TYPES = ['deprecation', 'intervention', 'csp-violation']

/**
 * Starts collecting page problems from a window and passes each one to `add`.
 *
 * Listens for `securitypolicyviolation` and resource `error` events in the capture phase,
 * observes `deprecation`, `intervention` and `csp-violation` reports (including ones made
 * before it started), and, on an `https:` page, resource timing entries with `http:` URLs.
 * Each source is skipped where the browser lacks it.
 *
 * @param win - The window to watch.
 * @param add - Receives each issue and where it came from: `event`, `report` or `timing`.
 * @returns A function that removes every listener and observer.
 */
export function collectIssues(
  win: Window & typeof globalThis,
  add: (issue: Issue, origin: string) => void,
): () => void {
  const doc = win.document
  const secure = win.location.protocol === 'https:'
  const cleanups: Array<() => void> = []

  const listen = (target: EventTarget, type: string, listener: (event: Event) => void) => {
    target.addEventListener(type, listener, true)
    cleanups.push(() => target.removeEventListener(type, listener, true))
  }

  listen(doc, 'securitypolicyviolation', (event) =>
    add(fromViolation(event as SecurityPolicyViolationEvent), 'event'),
  )

  listen(win, 'error', (event) => {
    const target = event.target as Element | null
    if (target?.nodeType !== 1) return
    const issue = fromResourceError(target, secure)
    if (issue) add(issue, 'event')
  })

  if (typeof win.ReportingObserver === 'function') {
    try {
      const observer = new win.ReportingObserver(
        (reports) =>
          reports.forEach((report) => {
            const issue = fromReport(report)
            if (issue) add(issue, 'report')
          }),
        { types: REPORT_TYPES, buffered: true },
      )
      observer.observe()
      cleanups.push(() => observer.disconnect())
    } catch {}
  }

  if (secure && typeof win.PerformanceObserver === 'function') {
    const onEntries = (entries: PerformanceEntryList) =>
      entries.forEach((entry) => {
        const issue = fromResourceEntry(entry as PerformanceResourceTiming, secure)
        if (issue) add(issue, 'timing')
      })
    try {
      const observer = new win.PerformanceObserver((list) => onEntries(list.getEntries()))
      cleanups.push(() => observer.disconnect())
      try {
        observer.observe({ type: 'resource', buffered: true })
      } catch {
        // Older Safari only accepts `entryTypes`, which has no `buffered`.
        observer.observe({ entryTypes: ['resource'] })
        onEntries(win.performance.getEntriesByType('resource'))
      }
    } catch {}
  }

  return () => cleanups.splice(0).forEach((cleanup) => cleanup())
}
