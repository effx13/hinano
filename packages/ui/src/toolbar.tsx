import type { JSX } from 'solid-js'
import { For, splitProps } from 'solid-js'

/** Horizontal bar that sits at the top of a panel. */
export function Toolbar(props: { children: JSX.Element; class?: string }) {
  return (
    <div class={props.class ? `toolbar ${props.class}` : 'toolbar'} role="toolbar">
      {props.children}
    </div>
  )
}

/** Icon-only toolbar button. `label` is used for screen readers and the tooltip. */
export function ToolbarButton(
  props: {
    label: string
    active?: boolean
    children: JSX.Element
  } & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>,
) {
  const [local, rest] = splitProps(props, ['label', 'active', 'children', 'onClick'])

  const click = (event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => {
    const handler = local.onClick
    if (typeof handler === 'function') handler(event)
    else if (Array.isArray(handler)) handler[0](handler[1], event)
  }

  // With a spread, onClick is delegated to document, which the shell's event isolation blocks.
  return (
    <button
      type="button"
      class="icon-button"
      classList={{ active: !!local.active }}
      on:click={click as (event: MouseEvent) => void}
      aria-label={local.label}
      aria-pressed={local.active === undefined ? undefined : local.active}
      title={local.label}
      {...rest}
    >
      {local.children}
    </button>
  )
}

/** Thin vertical separator between toolbar groups. */
export function ToolbarDivider() {
  return <span class="toolbar-divider" aria-hidden="true" />
}

/** Pushes the following toolbar items to the right edge. */
export function ToolbarSpacer() {
  return <span class="toolbar-spacer" />
}

/** Search field that grows to fill the toolbar. */
export function FilterInput(props: {
  value: string
  onInput: (value: string) => void
  placeholder?: string
  label?: string
}) {
  return (
    <input
      class="filter"
      type="search"
      placeholder={props.placeholder ?? 'Filter'}
      aria-label={props.label ?? props.placeholder ?? 'Filter'}
      autocapitalize="off"
      autocomplete="off"
      spellcheck={false}
      value={props.value}
      onInput={(event) => props.onInput(event.currentTarget.value)}
    />
  )
}

/** Compact select for toolbars. */
export function ToolbarSelect<T extends string>(props: {
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onChange: (value: T) => void
  label: string
}) {
  return (
    <select
      class="select"
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value as T)}
    >
      <For each={props.options}>
        {(option) => <option value={option.value}>{option.label}</option>}
      </For>
    </select>
  )
}

/** Labelled checkbox for toolbars, such as "Preserve log". */
export function ToolbarCheckbox(props: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: JSX.Element
}) {
  return (
    <label class="toolbar-check">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
      />
      {props.children}
    </label>
  )
}
