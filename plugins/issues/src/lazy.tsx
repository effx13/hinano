import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { auditDocument } from './audit'
import { collectIssues } from './collect'
import type { EarlyIssues } from './early'
import type { IssueStore } from './issues'
import { createIssueStore, throttle } from './issues'
import { IssuesPanel } from './panel'
import css from './styles.css?inline'

/** A running collection: the store being filled and how to follow or end it. */
export interface IssuesState {
  store: IssueStore
  /** Checks the page's markup again. */
  audit(): void
  subscribe(listener: () => void): () => void
  clear(): void
  dispose(): void
}

export function collect(context: PluginContext, early: EarlyIssues): IssuesState {
  const store = createIssueStore()
  const listeners = new Set<() => void>()
  const notify = throttle(() => {
    context.ui.setBadge(store.size() || undefined)
    listeners.forEach((listener) => listener())
  }, 100)
  const add: IssueStore['add'] = (issue, origin, time) => {
    const changed = store.add(issue, origin, time)
    if (changed) notify()
    return changed
  }
  early.watch(false)
  const stop = collectIssues(window, add, early.events.splice(0))
  return {
    store,
    audit() {
      store.clear('improvement')
      auditDocument(document).forEach((issue) => store.add(issue))
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    clear() {
      store.clear()
      notify()
    },
    dispose() {
      stop()
      notify.cancel()
      listeners.clear()
      context.ui.setBadge()
    },
  }
}

export function mount(container: HTMLElement, context: PluginContext, state: IssuesState): Cleanup {
  state.audit()
  const stop = context.ui.onVisibilityChange((active) => active && state.audit())
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(
    () => <IssuesPanel store={state.store} subscribe={state.subscribe} clear={state.clear} />,
    container,
  )
  return () => {
    stop()
    dispose()
    removeStyle()
  }
}
