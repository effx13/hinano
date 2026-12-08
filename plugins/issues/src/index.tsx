import type { PluginContext } from '@hinano/plugin-kit'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { collectIssues } from './collect'
import type { IssueStore } from './issues'
import { createIssueStore, throttle } from './issues'
import { IssuesPanel } from './panel'
import css from './styles.css?inline'

interface State {
  store: IssueStore
  listeners: Set<() => void>
  clear(): void
}

const states = new WeakMap<PluginContext, State>()

/**
 * Issues panel, like Chrome's: problems the page has that do not show up as errors.
 *
 * - Content Security Policy violations, enforced and report-only, from
 *   `securitypolicyviolation` events and `csp-violation` reports.
 * - Deprecated API uses and browser interventions, from `ReportingObserver`.
 * - Mixed content: `http:` resources on an `https:` page, from resource timing entries and
 *   failed loads.
 * - Elements whose `src` or `href` failed to load.
 *
 * Collection starts when the plugin is added, not when the tab is first opened, and reports
 * the browser buffered before that are included. Identical issues are merged with a count,
 * grouped by kind, and expand to show the source location, blocked URI, directive and
 * message. The tab shows the number of distinct issues as a badge. At most 300 distinct
 * issues are kept, the oldest dropped first.
 *
 * @remarks
 * Deprecations and interventions need `ReportingObserver`, and in practice only Chromium
 * browsers report them. Firefox and Safari (including iOS) show the other kinds; CSP
 * violations come from `securitypolicyviolation` events there, which only see violations
 * after the plugin was added.
 * Blocked mixed content is found through the element's `error` event; `fetch()` and XHR
 * requests the browser blocks are not, since they leave no element or timing entry.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { issuesPlugin } from '@hinano/plugin-issues'
 *
 * init({ plugins: [issuesPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools/dist/hinano.js" data-plugins="issues"></script>
 */
export const issuesPlugin = definePlugin({
  id: 'issues',
  name: 'Issues',
  setup(context) {
    const store = createIssueStore()
    const listeners = new Set<() => void>()
    const notify = throttle(() => {
      context.ui.setBadge(store.size() || undefined)
      listeners.forEach((listener) => listener())
    }, 100)
    const stop = collectIssues(window, (issue, origin) => {
      if (store.add(issue, origin)) notify()
    })
    states.set(context, {
      store,
      listeners,
      clear() {
        store.clear()
        notify()
      },
    })
    return () => {
      stop()
      notify.cancel()
      listeners.clear()
      context.ui.setBadge()
      states.delete(context)
    }
  },
  render(container, context) {
    const state = states.get(context)
    if (!state) return undefined
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const subscribe = (listener: () => void) => {
      state.listeners.add(listener)
      return () => state.listeners.delete(listener)
    }
    const dispose = render(
      () => <IssuesPanel store={state.store} subscribe={subscribe} clear={state.clear} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { collectIssues } from './collect'
export {
  createIssueStore,
  formatSource,
  fromReport,
  fromResourceEntry,
  fromResourceError,
  fromViolation,
  groupIssues,
  KIND_LABELS,
} from './issues'
export type { CspViolation, Issue, IssueEntry, IssueGroup, IssueKind, IssueStore } from './issues'

export default issuesPlugin
