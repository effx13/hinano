import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import type { EarlyIssues } from './early'
import { createEarlyIssues, whenIssue } from './early'
import type * as panelModule from './lazy'
import type { IssuesState } from './lazy'

type Panel = typeof panelModule

const loadPanel = lazy(() => import('./lazy'))

/**
 * Creates the Issues panel, like Chrome's: problems the page has that do not show up as
 * errors.
 *
 * - Content Security Policy violations, enforced and report-only, from
 *   `securitypolicyviolation` events and `csp-violation` reports.
 * - Deprecated API uses, browser interventions and permissions policy violations, from
 *   `ReportingObserver`.
 * - Mixed content: `http:` resources on an `https:` page, from resource timing entries and
 *   failed loads. Loopback addresses such as `http://localhost` are not mixed content.
 * - Elements whose `src` or `href` failed to load, with the HTTP status where known.
 * - Quirks mode and form markup that keeps autofill or labels from working, checked each time
 *   the tab is shown.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * The plugin watches from the moment it is added, not from when the tab is first opened, and
 * reports the browser buffered before that are included. With the script-tag build,
 * `hinano.js` also keeps the CSP violation and failed load events from the moment it runs (up
 * to 100), so those are listed from page start. The panel's code is a separate file: it loads
 * in the background at the first sign of a problem, or when the tab is opened, and a page
 * without problems never fetches it.
 *
 * Identical issues are merged with a count, grouped by kind, and expand to show the source
 * location, blocked URI, directive and message. The tab shows the number of distinct issues
 * as a badge, also while the panel has never been opened. At most 300 distinct issues are
 * kept, the oldest dropped first. `data:` and `blob:` URLs are cut to 64 characters and
 * other long values to 1000.
 *
 * @returns A new plugin instance with id `issues`. Create one per hinano instance.
 *
 * @remarks
 * Deprecations, interventions and permissions policy violations need `ReportingObserver`, and in practice only Chromium
 * browsers report them. Firefox and Safari (including iOS) show the other kinds. From npm,
 * without `hinano.js`, CSP violations and failed loads in those browsers are only seen after
 * the plugin was added.
 * Blocked mixed content is found through the element's `error` event; `fetch()` and XHR
 * requests the browser blocks are not, since they leave no element or timing entry.
 *
 * @example
 * import { init, consolePlugin, issuesPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [consolePlugin(), issuesPlugin()] })
 */
export function issuesPlugin(): HinanoPlugin {
  let begin: ((panel: Panel) => IssuesState) | undefined

  return definePlugin({
    id: 'issues',
    name: 'Issues',
    order: 57,

    setup(context) {
      const shared = (globalThis as { __HINANO_SHARED__?: { issues?: EarlyIssues } })
        .__HINANO_SHARED__?.issues
      const early = shared ?? createEarlyIssues()
      let state: IssuesState | undefined
      if (!shared) early.watch(true)
      begin = (panel) => (state ??= panel.collect(context, early))
      // Stops waiting before loading, so a blocked panel script cannot ask for itself again.
      const stop = whenIssue(early, () => {
        loadPanel().then(
          (panel) => begin?.(panel),
          () => undefined,
        )
      })
      return () => {
        begin = undefined
        stop()
        state?.dispose()
        early.watch(!!shared)
      }
    },

    render: (container, context) =>
      mountLazy(
        container,
        loadPanel,
        (panel) => begin && panel.mount(container, context, begin(panel)),
      ),
  })
}

export { auditDocument } from './audit'
export { collectIssues } from './collect'
export { createEarlyIssues, whenIssue } from './early'
export type { EarlyIssues } from './early'
export {
  createIssueStore,
  formatSource,
  fromReport,
  fromResourceEntry,
  fromResourceError,
  fromViolation,
  groupIssues,
  isInsecureUrl,
  KIND_LABELS,
  shortUrl,
} from './issues'
export type { CspViolation, Issue, IssueEntry, IssueGroup, IssueKind, IssueStore } from './issues'
export type { IssuesState } from './lazy'

export default issuesPlugin
