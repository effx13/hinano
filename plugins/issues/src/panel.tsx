import { ClearIcon } from '@hinano/ui/icons'
import { EmptyState, KeyValueList } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import type { IssueEntry, IssueKind, IssueStore } from './issues'
import { formatSource, KIND_LABELS } from './issues'

const KINDS = Object.keys(KIND_LABELS) as IssueKind[]

const time = (value: number) => new Date(value).toLocaleTimeString()

function IssueDetails(props: { entry: IssueEntry; count: () => number; last: () => string }) {
  const entry = props.entry
  const items: Array<[string, JSX.Element]> = [
    ['Message', entry.message],
    [entry.kind === 'csp' ? 'Blocked URI' : 'URL', entry.url],
    ['Directive', entry.directive],
    ['Disposition', entry.disposition],
    ['Source', formatSource(entry)],
    ['Sample', entry.sample],
    ['Element', entry.element],
    ['Id', entry.id],
    ['Removal', entry.removal],
    ['Count', <>{props.count()}</>],
    ['First seen', time(entry.first)],
    ['Last seen', <>{props.last()}</>],
  ]
  return <KeyValueList items={items.filter((item) => item[1] !== undefined)} />
}

function IssueItem(props: { entry: IssueEntry; version: number }) {
  const [open, setOpen] = createSignal(false)
  const count = () => (props.version, props.entry.count)
  const last = () => (props.version, time(props.entry.last))
  return (
    <li class="issue">
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          <span class="issue-title">{props.entry.title}</span>
          <Show when={count() > 1}>
            <span class="badge">{count()}</span>
          </Show>
        </summary>
        <Show when={open()}>
          <IssueDetails entry={props.entry} count={count} last={last} />
        </Show>
      </details>
    </li>
  )
}

/** The Issues panel UI over a store that the plugin's setup fills. */
export function IssuesPanel(props: {
  store: IssueStore
  subscribe: (listener: () => void) => () => void
  clear: () => void
}) {
  const [version, setVersion] = createSignal(0)
  onCleanup(props.subscribe(() => setVersion((value) => value + 1)))

  const list = createMemo(() => (version(), props.store.list()))
  const total = () => list().length

  return (
    <div class="issues">
      <Toolbar>
        <ToolbarButton label="Clear issues" onClick={props.clear} disabled={!total()}>
          <ClearIcon />
        </ToolbarButton>
        <span class="issues-count muted" role="status">
          {total() === 1 ? '1 issue' : `${total()} issues`}
        </span>
      </Toolbar>
      <div class="issues-list" tabindex="0" role="region" aria-label="Issues">
        <Show
          when={total()}
          fallback={
            <EmptyState
              title="No issues"
              description="CSP violations, failed resources, deprecations and other problems show up here."
            />
          }
        >
          <For each={KINDS}>
            {(kind) => {
              const issues = createMemo(() => list().filter((entry) => entry.kind === kind))
              return (
                <Show when={issues().length}>
                  <section class="issues-group">
                    <h2>
                      {KIND_LABELS[kind]}
                      <span class="badge">{issues().length}</span>
                    </h2>
                    <ul>
                      <For each={issues()}>
                        {(entry) => <IssueItem entry={entry} version={version()} />}
                      </For>
                    </ul>
                  </section>
                </Show>
              )
            }}
          </For>
        </Show>
      </div>
    </div>
  )
}
