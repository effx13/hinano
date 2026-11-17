import type { JSX } from 'solid-js'
import { For, Show } from 'solid-js'

/** Centered message for empty lists and panels with nothing to show yet. */
export function EmptyState(props: { title: string; description?: string; children?: JSX.Element }) {
  return (
    <div class="empty">
      <div class="empty-title">{props.title}</div>
      <Show when={props.description}>
        <div class="muted">{props.description}</div>
      </Show>
      {props.children}
    </div>
  )
}

export interface TabItem {
  id: string
  label: string
  badge?: string | number
}

/** Secondary tab strip inside a panel, such as Headers / Preview / Response. */
export function Tabs(props: {
  tabs: readonly TabItem[]
  active: string
  onChange: (id: string) => void
  children?: JSX.Element
}) {
  return (
    <div class="subtabs" role="tablist">
      <For each={props.tabs}>
        {(tab) => (
          <button
            type="button"
            role="tab"
            class="subtab"
            aria-selected={tab.id === props.active}
            onClick={() => props.onChange(tab.id)}
          >
            {tab.label}
            <Show when={tab.badge !== undefined}>
              <span class="badge">{tab.badge}</span>
            </Show>
          </button>
        )}
      </For>
      {props.children}
    </div>
  )
}

/** Collapsible titled block, such as "Response Headers". */
export function Section(props: { title: string; open?: boolean; children: JSX.Element }) {
  return (
    <details class="section" open={props.open ?? true}>
      <summary class="section-title">{props.title}</summary>
      <div class="section-body">{props.children}</div>
    </details>
  )
}

/** Two-column list of names and values, such as headers or page info. */
export function KeyValueList(props: {
  items: ReadonlyArray<readonly [string, JSX.Element | string | number | undefined]>
}) {
  return (
    <dl class="kv">
      <For each={props.items}>
        {([key, value]) => (
          <>
            <dt>{key}</dt>
            <dd>{value ?? '–'}</dd>
          </>
        )}
      </For>
    </dl>
  )
}

/** Monospaced text with line numbers, for scripts, styles and response bodies. */
export function CodeView(props: { code: string; maxLines?: number; wrap?: boolean }) {
  const lines = () => {
    const all = props.code.split('\n')
    const max = props.maxLines ?? 20_000
    return all.length > max ? all.slice(0, max).concat(`… ${all.length - max} more lines`) : all
  }

  return (
    <div class="code" classList={{ wrap: !!props.wrap }}>
      <For each={lines()}>
        {(line, index) => (
          <div class="code-line">
            <span class="code-number">{index() + 1}</span>
            <span class="code-text">{line}</span>
          </div>
        )}
      </For>
    </div>
  )
}
