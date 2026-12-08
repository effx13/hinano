import type { RemoteObject, Session } from '@hinano/protocol'
import { createEffect, createMemo, createSignal, For, on } from 'solid-js'
import { ClearIcon } from '@hinano/ui/icons'
import { ConsoleMessage } from './message'
import { Prompt } from './prompt'
import { NodeLinkContext, SessionContext } from '@hinano/ui/remote-object'
import { entryText } from './store'
import type { ConsoleStore, Level } from './store'

const LEVEL_FILTERS: Array<{ value: string; label: string; levels: Level[] }> = [
  { value: 'default', label: 'Default levels', levels: ['info', 'warning', 'error'] },
  { value: 'all', label: 'All levels', levels: ['verbose', 'info', 'warning', 'error'] },
  { value: 'warning', label: 'Warnings', levels: ['warning', 'error'] },
  { value: 'error', label: 'Errors', levels: ['error'] },
]

const STICK_THRESHOLD = 24

export function ConsoleTab(props: {
  session: Session
  store: ConsoleStore
  onRevealNode?: (value: RemoteObject) => void
}) {
  const store = props.store
  const [filter, setFilter] = createSignal('')
  const [levelFilter, setLevelFilter] = createSignal('default')
  let list!: HTMLDivElement
  let stick = true

  const visible = createMemo(() => {
    const levels = (LEVEL_FILTERS.find((item) => item.value === levelFilter()) ?? LEVEL_FILTERS[0]!)
      .levels
    const text = filter().toLowerCase()
    return store.entries().filter((entry) => {
      if (entry.kind === 'command' || entry.kind === 'result') return !text
      if (!levels.includes(entry.level)) return false
      return !text || entryText(entry).toLowerCase().includes(text)
    })
  })

  createEffect(
    on(visible, () => {
      if (stick) list.scrollTop = list.scrollHeight
    }),
  )

  const run = async (code: string) => {
    stick = true
    await store.evaluate(code)
  }

  return (
    <SessionContext.Provider value={props.session}>
      <NodeLinkContext.Provider value={props.onRevealNode}>
        <div class="console">
          <div class="toolbar">
            <button
              type="button"
              class="icon-button"
              aria-label="Clear console"
              onClick={store.clear}
            >
              <ClearIcon />
            </button>
            <input
              class="filter"
              type="search"
              placeholder="Filter"
              aria-label="Filter messages"
              value={filter()}
              onInput={(event) => setFilter(event.currentTarget.value)}
            />
            <select
              class="select"
              aria-label="Log levels"
              value={levelFilter()}
              onChange={(event) => setLevelFilter(event.currentTarget.value)}
            >
              <For each={LEVEL_FILTERS}>
                {(item) => <option value={item.value}>{item.label}</option>}
              </For>
            </select>
          </div>
          <div
            class="messages"
            ref={list}
            onScroll={() => {
              stick = list.scrollHeight - list.scrollTop - list.clientHeight < STICK_THRESHOLD
            }}
          >
            <For each={visible()}>{(entry) => <ConsoleMessage entry={entry} />}</For>
          </div>
          <Prompt session={props.session} onRun={run} />
        </div>
      </NodeLinkContext.Provider>
    </SessionContext.Provider>
  )
}
