import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { collectIssues } from './collect'
import type { EarlyIssues } from './early'
import type { IssueStore } from './issues'
import { createIssueStore, throttle } from './issues'
import { IssuesPanel } from './panel'
import css from './styles.css?inline'

/** A running collection: the store being filled and how to follow or end it. */
export interface IssuesState {
  store: IssueStore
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
  early.watch(false)
  const stop = collectIssues(
    window,
    (issue, origin, time) => {
      if (store.add(issue, origin, time)) notify()
    },
    early.events.splice(0),
  )
  return {
    store,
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
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(
    () => <IssuesPanel store={state.store} subscribe={state.subscribe} clear={state.clear} />,
    container,
  )
  return () => {
    dispose()
    removeStyle()
  }
}
