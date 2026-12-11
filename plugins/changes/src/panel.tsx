import { copyText } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { CloseIcon, CopyIcon, Icon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarSpacer } from '@hinano/ui/toolbar'
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import type { DiffLine } from './diff'
import { groupLabel, linesOf, titleOf, toCss } from './format'
import { isGone } from './journal'
import type { Change, Journal } from './journal'
import type { AgentAccess } from './watch'

const MAX_LINES = 200
const MAX_LINE_LENGTH = 1000
const SIGNS = { add: '+', remove: '-', same: '', gap: '' }
const SPOKEN = { add: 'added ', remove: 'removed ', same: '', gap: '' }

const UndoIcon = () => (
  <Icon>
    <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
)

function Diff(props: { lines: DiffLine[] }) {
  return (
    <div class="changes-diff">
      <For each={props.lines.slice(0, MAX_LINES)}>
        {(line) => (
          <div class={`changes-line changes-${line.type}`}>
            <span class="changes-sign" aria-hidden="true">
              {SIGNS[line.type]}
            </span>
            <span class="changes-text">
              <span class="changes-spoken">{SPOKEN[line.type]}</span>
              {line.text.length > MAX_LINE_LENGTH
                ? `${line.text.slice(0, MAX_LINE_LENGTH)}…`
                : line.text}
            </span>
          </div>
        )}
      </For>
      <Show when={props.lines.length > MAX_LINES}>
        <div class="changes-line changes-gap">
          <span class="changes-sign" />
          {props.lines.length - MAX_LINES} more lines
        </div>
      </Show>
    </div>
  )
}

const REVEAL = 'elements.revealObject'

export function ChangesPanel(props: {
  context: PluginContext
  journal: Journal
  agent: AgentAccess
}) {
  const { ui } = props.context
  const [version, setVersion] = createSignal(0)
  const [tick, setTick] = createSignal(0)
  const [active, setActive] = createSignal(ui.isActive())
  const [status, setStatus] = createSignal('')
  const [confirming, setConfirming] = createSignal(false)
  let statusTimer: ReturnType<typeof setTimeout> | undefined
  let confirmTimer: ReturnType<typeof setTimeout> | undefined

  const changes = createMemo(() => (version(), props.journal.list().slice()))
  const groups = createMemo(() => Array.from(new Set(changes().map((change) => change.group))))

  const offs = [
    props.journal.subscribe(() => {
      clearTimeout(confirmTimer)
      setConfirming(false)
      setVersion((value) => value + 1)
    }),
    ui.onVisibilityChange(setActive),
  ]
  onCleanup(() => {
    offs.forEach((off) => off())
    clearTimeout(statusTimer)
    clearTimeout(confirmTimer)
  })

  createEffect(() => {
    if (!active() || !changes().length) return
    const timer = setInterval(() => setTick((value) => value + 1), 1000)
    onCleanup(() => clearInterval(timer))
  })

  const copy = async (list: readonly Change[]) => {
    setStatus((await copyText(toCss(list), ui.root)) ? 'Copied' : 'Copy failed')
    clearTimeout(statusTimer)
    statusTimer = setTimeout(() => setStatus(''), 2000)
  }

  const commands = props.context.commands as unknown as {
    has(id: string): boolean
    execute(id: string, ...args: unknown[]): Promise<unknown>
  }
  const reveal = async (element: Element) => {
    try {
      await commands.execute(REVEAL, props.agent.register(element))
    } catch {
      setStatus('Not in the Elements panel')
      clearTimeout(statusTimer)
      statusTimer = setTimeout(() => setStatus(''), 2000)
    } finally {
      props.agent.release()
    }
  }

  const reportRevert = (done: boolean) => {
    if (done) return
    setStatus('Could not revert')
    clearTimeout(statusTimer)
    statusTimer = setTimeout(() => setStatus(''), 2000)
  }

  const revertAll = () => {
    if (confirming()) return reportRevert(props.journal.revertAll())
    setConfirming(true)
    clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => setConfirming(false), 4000)
  }

  return (
    <div class="changes">
      <Toolbar>
        <span class="changes-count">
          {status() || `${changes().length} ${changes().length === 1 ? 'change' : 'changes'}`}
        </span>
        <span class="changes-spoken" role="status">
          {status()}
        </span>
        <ToolbarSpacer />
        <button
          type="button"
          class="button"
          disabled={!changes().length}
          onClick={() => void copy(changes())}
        >
          Copy as CSS
        </button>
        <button
          type="button"
          class="button"
          classList={{ 'changes-confirm': confirming() }}
          disabled={!changes().length}
          onClick={revertAll}
        >
          {confirming() ? `Revert ${changes().length}?` : 'Revert all'}
        </button>
      </Toolbar>
      <div class="changes-body" tabindex="0" role="region" aria-label="Changes">
        <Show
          when={changes().length}
          fallback={
            <EmptyState
              title="No changes"
              description="Edits made in the Elements panel and to local and session storage appear here. Edits made before this panel loaded are not listed."
            />
          }
        >
          <For each={groups()}>
            {(group) => {
              const own = createMemo(() => changes().filter((change) => change.group === group))
              const label = () => (version(), tick(), groupLabel(group))
              return (
                <div class="changes-group">
                  <div class="changes-head">
                    <Show
                      when={typeof group !== 'string' && commands.has(REVEAL) && group}
                      fallback={<span class="changes-label">{label()}</span>}
                    >
                      {(element) => (
                        <button
                          type="button"
                          class="changes-label changes-link"
                          aria-label={`Show ${label()} in Elements`}
                          onClick={() => void reveal(element())}
                        >
                          {label()}
                        </button>
                      )}
                    </Show>
                    <ToolbarButton
                      label={`Copy changes of ${label()} as CSS`}
                      onClick={() => void copy(own())}
                    >
                      <CopyIcon />
                    </ToolbarButton>
                  </div>
                  <For each={own()}>
                    {(change) => {
                      const lines = createMemo(() => (version(), linesOf(change)))
                      const title = () => (version(), titleOf(change))
                      const gone = createMemo(() => (version(), tick(), isGone(change)))
                      return (
                        <div class="changes-item">
                          <div class="changes-title">
                            <span class="changes-name">
                              {title()}
                              <Show when={gone()}> · no longer in the page</Show>
                            </span>
                            <ToolbarButton
                              label={`${gone() ? 'Dismiss' : 'Revert'} ${title()} of ${label()}`}
                              onClick={() => reportRevert(props.journal.revert(change))}
                            >
                              <Show when={gone()} fallback={<UndoIcon />}>
                                <CloseIcon />
                              </Show>
                            </ToolbarButton>
                          </div>
                          <Diff lines={lines()} />
                        </div>
                      )
                    }}
                  </For>
                </div>
              )
            }}
          </For>
        </Show>
      </div>
    </div>
  )
}
