import { ClearIcon } from '@hinano/ui/icons'
import { EmptyState, KeyValueList } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import type { IssueEntry, IssueKind, IssueStore } from './issues'
import { formatSource, groupIssues, KIND_LABELS } from './issues'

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
            <span class="badge" title={`${count()} times`}>
              {count()}
            </span>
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

  const groups = createMemo(() => (version(), groupIssues(props.store.list())))
  const groupOf = (kind: IssueKind) => groups().find((group) => group.kind === kind)
  const total = () => groups().reduce((sum, group) => sum + group.issues.length, 0)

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
              description="CSP violations, mixed content, failed resources, deprecations and interventions show up here."
            />
          }
        >
          <For each={KINDS}>
            {(kind) => (
              <Show when={groupOf(kind)}>
                {(group) => (
                  <section class="issues-group">
                    <h2>
                      {group().label}
                      <span class="badge">{group().issues.length}</span>
                    </h2>
                    <ul>
                      <For each={group().issues}>
                        {(entry) => <IssueItem entry={entry} version={version()} />}
                      </For>
                    </ul>
                  </section>
                )}
              </Show>
            )}
          </For>
        </Show>
      </div>
    </div>
  )
}
