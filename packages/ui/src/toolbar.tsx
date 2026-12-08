import type { JSX } from 'solid-js'
import { For, splitProps } from 'solid-js'

/**
 * Horizontal bar that sits at the top of a panel and holds its actions, such
 * as record, clear and a filter field.
 *
 * @param props.children - Toolbar items, typically {@link ToolbarButton},
 * {@link FilterInput}, {@link ToolbarSelect}, {@link ToolbarCheckbox},
 * {@link ToolbarDivider} and {@link ToolbarSpacer}.
 * @param props.class - Extra class names, added after the base `toolbar`
 * class.
 * @returns An element with `role="toolbar"`.
 *
 * @remarks
 * On touch screens (`pointer: coarse`) the bar grows to 44px and buttons get a
 * 44px minimum width so every control is an adequate touch target.
 *
 * @example
 * import { ClearIcon, RecordIcon } from '@hinano/ui/icons'
 * import { FilterInput, Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
 *
 * <Toolbar>
 *   <ToolbarButton
 *     label={recording() ? 'Stop recording' : 'Record'}
 *     active={recording()}
 *     onClick={() => setRecording(!recording())}
 *   >
 *     <RecordIcon />
 *   </ToolbarButton>
 *   <ToolbarButton label="Clear" onClick={clear}>
 *     <ClearIcon />
 *   </ToolbarButton>
 *   <FilterInput value={filter()} onInput={setFilter} label="Filter requests" />
 * </Toolbar>
 */
export function Toolbar(props: { children: JSX.Element; class?: string }) {
  return (
    <div class={props.class ? `toolbar ${props.class}` : 'toolbar'} role="toolbar">
      {props.children}
    </div>
  )
}

/**
 * Icon-only toolbar button. Put an icon from `@hinano/ui/icons` inside it.
 *
 * Any other `<button>` attribute, such as `disabled` or `id`, is passed
 * through. `onClick` is attached directly to the button rather than delegated
 * to the document, so it fires inside the shell's shadow root, which stops
 * events from leaving it. Both the function form and Solid's bound
 * `[handler, data]` form are supported.
 *
 * @param props.label - Accessible name, also shown as the hover tooltip
 * (`aria-label` and `title`). Describe the action, such as "Clear console".
 * @param props.active - Pressed state for toggle buttons such as "Record".
 * When it is a boolean the button gets the `active` class and `aria-pressed`;
 * leave it `undefined` for plain action buttons so they are not announced as
 * toggles.
 * @param props.children - Button content, normally a single icon.
 * @returns A `<button type="button">` element.
 *
 * @remarks
 * Passing `class` replaces the base `icon-button` class instead of adding to
 * it, so include it yourself (`class="icon-button record"`) to keep the
 * standard look. Likewise `title` and `type` override the defaults. The button
 * is at least 44px wide on touch screens.
 *
 * @example
 * import { TrashIcon } from '@hinano/ui/icons'
 * import { ToolbarButton } from '@hinano/ui/toolbar'
 *
 * <ToolbarButton label="Delete entry" disabled={!selected()} onClick={remove}>
 *   <TrashIcon />
 * </ToolbarButton>
 */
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

/**
 * Thin vertical separator between groups of toolbar items. It is hidden from
 * assistive technology.
 *
 * @returns A decorative `<span>`.
 */
export function ToolbarDivider() {
  return <span class="toolbar-divider" aria-hidden="true" />
}

/**
 * Flexible gap that pushes the toolbar items after it to the right edge.
 *
 * @returns An empty `<span>` that takes up the free space.
 *
 * @example
 * <Toolbar>
 *   <ToolbarButton label="Refresh" onClick={refresh}><RefreshIcon /></ToolbarButton>
 *   <ToolbarSpacer />
 *   <ToolbarButton label="Copy all" onClick={copy}><CopyIcon /></ToolbarButton>
 * </Toolbar>
 */
export function ToolbarSpacer() {
  return <span class="toolbar-spacer" />
}

/**
 * Search field that grows to fill the free space in a toolbar. It is a
 * controlled `<input type="search">` with autocapitalize, autocomplete and
 * spellcheck turned off, which matters on phone keyboards.
 *
 * @param props.value - Current text.
 * @param props.onInput - Called with the new text on every keystroke, and when
 * the field is cleared with the browser's clear button. It is not debounced,
 * so debounce expensive filtering yourself.
 * @param props.placeholder - Placeholder text. Defaults to `'Filter'`.
 * @param props.label - Accessible name. Defaults to the placeholder, so set it
 * when the placeholder alone is vague, such as "Filter requests".
 * @returns An `<input>` element.
 *
 * @remarks
 * On touch screens the font size is 16px so iOS Safari does not zoom the page
 * when the field gets focus.
 *
 * @example
 * const [filter, setFilter] = createSignal('')
 * const visible = createMemo(() => rows().filter((row) => row.name.includes(filter())))
 *
 * <FilterInput value={filter()} onInput={setFilter} label="Filter requests" />
 */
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

/**
 * Compact, controlled `<select>` for toolbars, such as a log level or a
 * database picker.
 *
 * @param props.value - Selected option value. It should match one of
 * `options`.
 * @param props.options - Choices in display order.
 * @param props.onChange - Called with the chosen value when the user picks an
 * option.
 * @param props.label - Accessible name. It is required because the select has
 * no visible label.
 * @returns A `<select>` element.
 *
 * @example
 * import { ToolbarSelect } from '@hinano/ui/toolbar'
 *
 * <ToolbarSelect
 *   label="Log level"
 *   value={level()}
 *   options={[
 *     { value: 'all', label: 'All levels' },
 *     { value: 'error', label: 'Errors' },
 *   ]}
 *   onChange={setLevel}
 * />
 */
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

/**
 * Labelled checkbox for toolbars, such as "Preserve log". The whole label is
 * clickable.
 *
 * @param props.checked - Whether the box is checked. The checkbox is
 * controlled.
 * @param props.onChange - Called with the new checked state when the user
 * toggles it.
 * @param props.children - Label text.
 * @returns A `<label>` wrapping the checkbox and its text.
 *
 * @example
 * <ToolbarCheckbox checked={preserve()} onChange={setPreserve}>
 *   Preserve log
 * </ToolbarCheckbox>
 */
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
