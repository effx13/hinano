import type { JSX } from 'solid-js'
import { For, Show } from 'solid-js'

/**
 * Centered message for empty lists and panels with nothing to show yet, such as
 * "No requests yet" or "Select an element".
 *
 * @param props.title - Main message, shown in a stronger style.
 * @param props.description - Optional secondary hint shown below the title in
 * muted text, such as how to produce data.
 * @param props.children - Optional extra content below the text, typically an
 * action button such as "Reload".
 * @returns A block element that fills the space it is given.
 *
 * @example
 * import { EmptyState } from '@hinano/ui/layout'
 *
 * <EmptyState
 *   title="No requests yet"
 *   description="Requests made while recording show up here."
 * />
 */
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

/** One tab of a {@link Tabs} strip. */
export interface TabItem {
  /** Value passed to `onChange` and compared against `active`. */
  id: string
  /** Visible text of the tab. */
  label: string
  /**
   * Small count or marker shown after the label, such as the number of
   * headers. Nothing is shown while it is `undefined`; `0` and `''` still
   * render a badge.
   */
  badge?: string | number
}

/**
 * Secondary tab strip inside a panel, such as Headers / Payload / Response in
 * the Network details. The strip only renders the buttons: render the active
 * tab's content yourself, for example with `<Switch>`.
 *
 * @param props.tabs - Tabs to show, in order.
 * @param props.active - `id` of the selected tab. The strip is controlled, so
 * it only changes when you update this value.
 * @param props.onChange - Called with the tab's `id` whenever a tab is
 * clicked, including the one that is already active.
 * @param props.children - Optional content placed after the tabs inside the
 * strip, such as a close button.
 * @returns An element with `role="tablist"` whose buttons have `role="tab"`
 * and `aria-selected`.
 *
 * @remarks
 * Tabs get larger padding on touch screens (`pointer: coarse`).
 *
 * @example
 * import { Tabs } from '@hinano/ui/layout'
 * import type { TabItem } from '@hinano/ui/layout'
 *
 * const tabs: TabItem[] = [
 *   { id: 'headers', label: 'Headers' },
 *   { id: 'response', label: 'Response' },
 * ]
 *
 * function Details() {
 *   const [tab, setTab] = createSignal('headers')
 *   return (
 *     <>
 *       <Tabs tabs={tabs} active={tab()} onChange={setTab} />
 *       <Switch>
 *         <Match when={tab() === 'headers'}>
 *           <HeadersTab />
 *         </Match>
 *         <Match when={tab() === 'response'}>
 *           <ResponseTab />
 *         </Match>
 *       </Switch>
 *     </>
 *   )
 * }
 */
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

/**
 * Collapsible titled block, such as "Response Headers", built on a native
 * `<details>` element so it works without extra state.
 *
 * @param props.title - Text of the clickable summary row.
 * @param props.open - Whether the section is expanded. The user can still
 * toggle it; a new value from you overrides their choice. Defaults to `true`.
 * @param props.children - Section content.
 * @returns A `<details>` element.
 *
 * @example
 * import { KeyValueList, Section } from '@hinano/ui/layout'
 *
 * <Section title="Response Headers">
 *   <KeyValueList items={Object.entries(response.headers)} />
 * </Section>
 */
export function Section(props: { title: string; open?: boolean; children: JSX.Element }) {
  return (
    <details class="section" open={props.open ?? true}>
      <summary class="section-title">{props.title}</summary>
      <div class="section-body">{props.children}</div>
    </details>
  )
}

/**
 * Two-column list of names and values, such as headers or page info, rendered
 * as a `<dl>`.
 *
 * @param props.items - `[name, value]` pairs in display order. A value can be
 * text, a number or any element (for example a link or a `JsonTree`).
 * `undefined` and `null` values show a dash (`–`); an empty string shows an
 * empty cell. Duplicate names are allowed, which suits HTTP headers.
 * @returns A description list element.
 *
 * @example
 * import { KeyValueList } from '@hinano/ui/layout'
 *
 * <KeyValueList
 *   items={[
 *     ['URL', location.href],
 *     ['Status', response.status],
 *     ['Remote address', response.remoteAddress],
 *   ]}
 * />
 */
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

/**
 * Simple monospaced text with line numbers, for short to medium bodies such as
 * request payloads and response text. Every line is rendered at once and there
 * is no syntax highlighting.
 *
 * @param props.code - Text to show, split on `\n`.
 * @param props.maxLines - Maximum number of lines to render. Longer text is cut
 * and ends with a `… N more lines` line. Defaults to `20000`.
 * @param props.wrap - Wrap long lines instead of scrolling horizontally.
 * Defaults to `false`.
 * @returns A block element with one row per line.
 *
 * @remarks
 * For large files, syntax highlighting or search hits, use `CodeViewer` from
 * `@hinano/ui/code-highlight`, which only renders the visible lines.
 *
 * @example
 * import { CodeView } from '@hinano/ui/layout'
 *
 * <CodeView code={responseText} maxLines={5000} wrap />
 */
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
