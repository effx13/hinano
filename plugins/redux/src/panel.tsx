import type { ReduxEntry, ReduxHookHandle, ReduxStore } from '@hinano/hooks'
import type { PluginContext } from '@hinano/plugin-kit'
import { PauseIcon, RecordIcon, TrashIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState, Tabs } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton, ToolbarDivider } from '@hinano/ui/toolbar'
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  on,
  onCleanup,
  Show,
  Switch,
} from 'solid-js'
import { diff, preview } from './diff'

type Tab = 'action' | 'state' | 'diff' | 'dispatch'

const TABS: { id: Tab; label: string }[] = [
  { id: 'action', label: 'Action' },
  { id: 'state', label: 'State' },
  { id: 'diff', label: 'Diff' },
  { id: 'dispatch', label: 'Dispatch' },
]

function typeOf(entry: ReduxEntry): string {
  const type = entry.action.type
  return typeof type === 'string' ? type : preview(type, 40)
}

function elapsed(ms: number): string {
  if (ms < 1000) return `+${ms}ms`
  if (ms < 60_000) return `+${(ms / 1000).toFixed(1)}s`
  return `+${Math.round(ms / 60_000)}m`
}

function DiffView(props: { before: unknown; after: unknown }) {
  const changes = createMemo(() => diff(props.before, props.after))
  return (
    <Show
      when={changes().length}
      fallback={<div class="redux-note">The state did not change.</div>}
    >
      <ul class="redux-diff">
        <For each={changes()}>
          {(change) => (
            <li class={`redux-change redux-${change.kind}`}>
              <span class="redux-path">{change.path}</span>
              <Show when={change.kind !== 'added'}>
                <span class="redux-before">{preview(change.before)}</span>
              </Show>
              <Show when={change.kind !== 'removed'}>
                <span class="redux-after">{preview(change.after)}</span>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}

function DispatchForm(props: { store: ReduxStore }) {
  const [text, setText] = createSignal('{ "type": "" }')
  const [error, setError] = createSignal('')

  const submit = (event: Event) => {
    event.preventDefault()
    try {
      const action = JSON.parse(text()) as { type?: unknown }
      if (typeof action !== 'object' || !action || action.type === undefined) {
        throw new Error('An action is an object with a "type".')
      }
      props.store.dispatch(action as { type: unknown })
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  return (
    <form class="redux-dispatch" onSubmit={submit}>
      <div class="redux-dispatch-row">
        <span class="redux-error">{error()}</span>
        <button type="submit" class="button">
          Dispatch
        </button>
      </div>
      <textarea
        class="redux-input"
        spellcheck={false}
        value={text()}
        onInput={(event) => setText(event.currentTarget.value)}
        aria-label="Action as JSON"
      />
    </form>
  )
}

function StorePanel(props: { store: ReduxStore; version: number; filter: string }) {
  const [selected, setSelected] = createSignal<number>()
  const [current, setCurrent] = createSignal<number>()
  const [tab, setTab] = createSignal<Tab>('action')

  const entries = createMemo(() => (props.version, props.store.entries.slice()))
  const latest = () => entries().length - 1

  createEffect(
    on(
      () => entries().length,
      () => setCurrent(undefined),
      { defer: true },
    ),
  )

  const index = () => Math.min(selected() ?? latest(), latest())
  const entry = () => entries()[index()]
  const active = () => current() ?? latest()

  const rows = createMemo(() => {
    const query = props.filter.trim().toLowerCase()
    return entries()
      .map((item, position) => ({ item, position }))
      .filter(({ item }) => !query || typeOf(item).toLowerCase().includes(query))
      .reverse()
  })

  const jump = (position: number) => {
    const target = entries()[position]
    if (!target) return
    props.store.jump(target.state)
    setCurrent(position === latest() ? undefined : position)
  }

  return (
    <SplitView
      first={
        <div class="redux-list-pane">
          <ol class="redux-list" role="listbox" aria-label="Actions">
            <For each={rows()}>
              {({ item, position }) => (
                <li
                  role="option"
                  class="redux-row"
                  classList={{
                    'redux-future': position > active(),
                    'redux-current': position === active(),
                  }}
                  aria-selected={position === index()}
                  onClick={() => setSelected(position)}
                >
                  <span class="redux-type">{typeOf(item)}</span>
                  <span class="redux-time">
                    {position ? elapsed(item.time - entries()[position - 1]!.time) : ''}
                  </span>
                  <Show when={position === index() && position !== active()}>
                    <button
                      type="button"
                      class="redux-jump"
                      onClick={(event) => {
                        event.stopPropagation()
                        jump(position)
                      }}
                    >
                      Jump
                    </button>
                  </Show>
                </li>
              )}
            </For>
          </ol>
        </div>
      }
      second={
        <div class="redux-detail">
          <Tabs tabs={TABS} active={tab()} onChange={(id) => setTab(id as Tab)} />
          <div class="redux-body">
            <Show when={entry()}>
              {(shown) => (
                <Switch>
                  <Match when={tab() === 'action'}>
                    <JsonTree value={shown().action} expandDepth={2} />
                  </Match>
                  <Match when={tab() === 'state'}>
                    <JsonTree value={shown().state} expandDepth={1} />
                  </Match>
                  <Match when={tab() === 'diff'}>
                    <DiffView before={entries()[index() - 1]?.state} after={shown().state} />
                  </Match>
                  <Match when={tab() === 'dispatch'}>
                    <DispatchForm store={props.store} />
                  </Match>
                </Switch>
              )}
            </Show>
          </div>
        </div>
      }
    />
  )
}

export function ReduxPanel(props: { context: PluginContext }) {
  const hook = props.context.hook<ReduxHookHandle>('redux')
  const [version, setVersion] = createSignal(0)
  const [chosen, setChosen] = createSignal<number>()
  const [filter, setFilter] = createSignal('')

  if (hook) onCleanup(hook.subscribe(() => setVersion((value) => value + 1)))

  const stores = createMemo(() => (version(), hook ? hook.stores.slice() : []))
  const store = () => stores().find((item) => item.id === chosen()) ?? stores()[0]
  const paused = () => (version(), !!store()?.paused)

  const togglePause = () => {
    const current = store()
    if (!current) return
    current.paused = !current.paused
    setVersion((value) => value + 1)
  }

  return (
    <div class="redux">
      <Show
        when={hook}
        fallback={
          <EmptyState
            title="The Redux hook is not installed"
            description="hinano has to load before the store is created. Put the hinano script first in <head>, or use the bundler plugin, and keep data-hooks enabled. A browser with the Redux DevTools extension uses the extension instead."
          />
        }
      >
        <Show
          when={store()}
          keyed
          fallback={
            <EmptyState
              title="No stores yet"
              description="Redux Toolkit's configureStore connects by default. With plain Redux use window.__REDUX_DEVTOOLS_EXTENSION__(), and with Zustand wrap the store in devtools()."
            />
          }
        >
          {(current) => (
            <>
              <Toolbar>
                <Show when={stores().length > 1}>
                  <select
                    class="select"
                    aria-label="Store"
                    value={current.id}
                    onChange={(event) => setChosen(Number(event.currentTarget.value))}
                  >
                    <For each={stores()}>
                      {(item) => <option value={item.id}>{item.name}</option>}
                    </For>
                  </select>
                  <ToolbarDivider />
                </Show>
                <ToolbarButton
                  label={paused() ? 'Resume recording' : 'Pause recording'}
                  active={paused()}
                  onClick={togglePause}
                >
                  <Show when={paused()} fallback={<PauseIcon />}>
                    <RecordIcon />
                  </Show>
                </ToolbarButton>
                <ToolbarButton
                  label="Commit (keep only the current state)"
                  onClick={() => current.commit()}
                >
                  <TrashIcon />
                </ToolbarButton>
                <ToolbarDivider />
                <input
                  type="search"
                  class="filter"
                  placeholder={stores().length > 1 ? 'Filter actions' : `Filter ${current.name}`}
                  aria-label="Filter actions"
                  value={filter()}
                  onInput={(event) => setFilter(event.currentTarget.value)}
                />
              </Toolbar>
              <StorePanel store={current} version={version()} filter={filter()} />
            </>
          )}
        </Show>
      </Show>
    </div>
  )
}
