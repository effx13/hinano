import type { RemoteObject, Session } from '@hinano/protocol'
import { copyText } from '@hinano/plugin-kit'
import { createEffect, createMemo, createSignal, For, on } from 'solid-js'
import { ClearIcon, CopyIcon } from '@hinano/ui/icons'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSelect } from '@hinano/ui/toolbar'
import { ConsoleMessage } from './message'
import { Prompt } from './prompt'
import { NodeLinkContext, SessionContext } from '@hinano/ui/remote-object'
import { createFilter, entryText } from './store'
import type { ConsoleEntry, ConsoleStore, Level } from './store'

const LEVELS: Level[] = ['verbose', 'info', 'warning', 'error']

const LEVEL_FILTERS: Array<{ value: Level; label: string }> = [
  { value: 'info', label: 'Default levels' },
  { value: 'verbose', label: 'All levels' },
  { value: 'warning', label: 'Warnings' },
  { value: 'error', label: 'Errors' },
]

const STICK_THRESHOLD = 24

export function ConsoleTab(props: {
  session: Session
  store: ConsoleStore
  onRevealNode?: (value: RemoteObject) => void
}) {
  const store = props.store
  const [filter, setFilter] = createSignal('')
  const [levelFilter, setLevelFilter] = createSignal<Level>('info')
  let list!: HTMLDivElement
  let stick = true

  const visible = createMemo(() => {
    const level = LEVELS.indexOf(levelFilter())
    const passes = createFilter(filter())
    const isShown = (group?: ConsoleEntry): boolean =>
      !group || (group.open[0]() && isShown(group.parent))
    return store
      .entries()
      .filter(
        (entry) =>
          isShown(entry.parent) &&
          (entry.kind === 'command' ||
            entry.kind === 'result' ||
            (LEVELS.indexOf(entry.level) >= level && passes(entryText(entry)))),
      )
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
          <Toolbar>
            <ToolbarButton label="Clear console" onClick={store.clear}>
              <ClearIcon />
            </ToolbarButton>
            <ToolbarButton
              label="Copy visible messages"
              onClick={() => void copyText(list.innerText)}
            >
              <CopyIcon />
            </ToolbarButton>
            <FilterInput label="Filter messages" value={filter()} onInput={setFilter} />
            <ToolbarSelect
              label="Log levels"
              value={levelFilter()}
              options={LEVEL_FILTERS}
              onChange={setLevelFilter}
            />
          </Toolbar>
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
