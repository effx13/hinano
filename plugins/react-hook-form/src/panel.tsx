import type { UiApi } from '@hinano/plugin-kit'
import { CloseIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState, KeyValueList } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSpacer } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { batch, createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import { getPath, inspectForm } from './form'
import type { FieldInfo, FormInfo, StateInfo } from './form'
import type { Highlight } from './highlight'
import type { FormTracker, TrackedForm } from './tracker'
import { isPlain, preview, toPlain } from './value'

type Filter = 'all' | 'errors' | 'dirty'
type Row = readonly [string, JSX.Element]

const REVEAL_MS = 2500
const FLAGS = ['dirty', 'touched', 'validating', 'disabled', 'unmounted'] as const
const UNTRACKED = 'The app does not read it, so React Hook Form does not compute it'

function resetForm({ reset, control }: TrackedForm['methods']) {
  if (reset) reset()
  else control._reset?.()
}

function Value(props: { value: unknown }) {
  const text = createMemo(() =>
    isPlain(props.value) ? JSON.stringify(toPlain(props.value)) : preview(props.value, 2000),
  )
  const tree = createMemo(() => (text(), isPlain(props.value) ? toPlain(props.value) : undefined))
  return (
    <Show when={tree()} fallback={<span class="rhf-value">{text()}</span>}>
      <JsonTree value={tree()} />
    </Show>
  )
}

function StateValue(props: { value: StateInfo['value'] }) {
  return (
    <Show
      when={props.value !== undefined}
      fallback={
        <span class="muted" title={UNTRACKED}>
          not tracked
        </span>
      }
    >
      <span class={typeof props.value === 'number' ? 'v-number' : 'v-boolean'}>
        {String(props.value)}
      </span>
    </Show>
  )
}

function Details(props: {
  form: TrackedForm
  field: FieldInfo
  version: number
  element: boolean
  onReveal: () => void
  onRun: (action: () => unknown) => void
  onClose: () => void
}) {
  const methods = () => props.form.methods
  const read = (key: '_formValues' | '_defaultValues') => (
    props.version,
    getPath(methods().control[key], props.field.name)
  )

  const rows = createMemo(() => {
    const { error, kind } = props.field
    const list: Row[] = []
    if (error) {
      list.push(['Error', <span class="v-error">{error.type || '–'}</span>])
      list.push(['Message', <span class="v-error">{error.message || '–'}</span>])
    }
    if (kind === 'error') return list
    list.push(['Value', <Value value={read('_formValues')} />])
    list.push(['Default', <Value value={read('_defaultValues')} />])
    for (const flag of FLAGS) {
      const value = props.field[flag]
      if (!value && flag !== 'dirty' && flag !== 'touched') continue
      list.push([flag[0]!.toUpperCase() + flag.slice(1), <StateValue value={value} />])
    }
    return list
  })

  return (
    <div class="rhf-detail" tabindex="0" role="region" aria-label="Field">
      <div class="rhf-detail-head">
        <h2>{props.field.name}</h2>
        <ToolbarButton label="Close" onClick={() => props.onClose()}>
          <CloseIcon />
        </ToolbarButton>
      </div>
      <div class="rhf-actions">
        <button
          type="button"
          class="button"
          disabled={!props.element}
          title={props.element ? undefined : 'No element found for this field'}
          onClick={() => props.onReveal()}
        >
          Show in page
        </button>
        <Show when={props.field.kind !== 'error' && methods().trigger}>
          <button
            type="button"
            class="button"
            onClick={() => props.onRun(() => methods().trigger!(props.field.name))}
          >
            Validate field
          </button>
        </Show>
        <Show when={props.field.kind === 'field' && methods().resetField}>
          <button
            type="button"
            class="button"
            onClick={() => props.onRun(() => methods().resetField!(props.field.name))}
          >
            Reset field
          </button>
        </Show>
      </div>
      <KeyValueList items={rows()} />
    </div>
  )
}

/** The React Hook Form panel UI. */
export function ReactHookFormPanel(props: {
  ui: UiApi
  highlight: Highlight
  track: (onChange: () => void) => FormTracker
}) {
  const { ui, highlight } = props
  const [forms, setForms] = createSignal<readonly TrackedForm[]>([])
  const [react, setReact] = createSignal(true)
  const [version, setVersion] = createSignal(0)
  const [chosen, setChosen] = createSignal<number>()
  const [selected, setSelected] = createSignal<string>()
  const [filter, setFilter] = createSignal<Filter>('all')
  const [query, setQuery] = createSignal('')
  const [status, setStatus] = createSignal('')
  const [info, setInfo] = createStore<FormInfo>({ state: [], fields: [] })

  const pick = (list: readonly TrackedForm[]) =>
    list.find((item) => item.id === chosen()) ?? list[0]
  const form = createMemo(() => pick(forms()))

  const refresh = () => {
    const list = tracker.list()
    const current = pick(list)
    batch(() => {
      if (current?.id !== form()?.id) {
        setSelected(undefined)
        setStatus('')
        highlight.show(undefined)
      }
      setForms(list)
      setReact(tracker.hasReact())
      setVersion((value) => value + 1)
      if (current) setInfo(reconcile(inspectForm(current.methods.control), { key: 'name' }))
    })
  }
  const tracker = props.track(refresh)
  let revealing = false

  const visible = (active: boolean) => {
    if (active) return tracker.start()
    tracker.stop()
    if (!revealing) highlight.show(undefined)
    revealing = false
  }
  visible(ui.isActive())
  onCleanup(ui.onVisibilityChange(visible))
  onCleanup(() => tracker.dispose())

  const errors = createMemo(() => info.fields.filter((field) => field.error).length)
  const dirty = createMemo(() => info.fields.filter((field) => field.dirty).length)
  const filters: Array<[Filter, () => string]> = [
    ['all', () => `All (${info.fields.length})`],
    ['errors', () => `Errors (${errors()})`],
    ['dirty', () => `Dirty (${dirty()})`],
  ]

  const rows = createMemo(() => {
    const text = query().trim().toLowerCase()
    return info.fields.filter(
      (field) =>
        (!text || field.name.toLowerCase().includes(text)) &&
        (filter() === 'all' || (filter() === 'errors' ? field.error : field.dirty)),
    )
  })

  const field = createMemo(() => info.fields.find((item) => item.name === selected()))
  const elementOf = (name: string) => {
    const current = form()
    return current && tracker.elementOf(current, name)
  }
  const element = createMemo(() => {
    const current = field()
    return current && elementOf(current.name)
  })

  const close = () => {
    setSelected(undefined)
    highlight.show(undefined)
  }

  const select = (name: string) => {
    if (selected() === name) return close()
    setSelected(name)
    highlight.show(elementOf(name))
  }

  const reveal = () => {
    const target = element()
    if (!target) return
    revealing = true
    ui.hide()
    target.scrollIntoView({ block: 'center' })
    highlight.show(target, REVEAL_MS)
  }

  const run = async (action: () => unknown) => {
    setStatus('')
    try {
      await action()
    } catch (reason) {
      setStatus(`Failed: ${(reason as Error)?.message ?? String(reason)}`)
    }
  }

  const choose = (id: number) => {
    setChosen(id)
    setSelected(undefined)
    highlight.show(undefined)
    refresh()
  }

  const nothing = () => {
    if (!info.fields.length) return 'This form has no registered fields'
    if (query().trim()) return 'No fields match the filter'
    return filter() === 'errors' ? 'No fields with errors' : 'No dirty fields'
  }

  return (
    <div class="rhf">
      <Show
        when={form()}
        fallback={
          <EmptyState
            title={react() ? 'No forms found' : 'No React app found'}
            description={
              react()
                ? 'Forms made with useForm from React Hook Form show up here while they are mounted.'
                : 'This page has no mounted React app.'
            }
          />
        }
      >
        {(current) => (
          <>
            <Toolbar>
              <Show
                when={forms().length > 1}
                fallback={<span class="rhf-name">{current().label}</span>}
              >
                <select
                  class="select rhf-picker"
                  aria-label="Form"
                  onChange={(event) => choose(Number(event.currentTarget.value))}
                >
                  <For each={forms()}>
                    {(item) => (
                      <option value={item.id} selected={item.id === current().id}>
                        {item.label}
                      </option>
                    )}
                  </For>
                </select>
              </Show>
              <ToolbarSpacer />
              <Show when={current().methods.trigger}>
                <button
                  type="button"
                  class="button"
                  onClick={() => void run(() => current().methods.trigger!())}
                >
                  Validate
                </button>
              </Show>
              <button
                type="button"
                class="button"
                onClick={() => void run(() => resetForm(current().methods))}
              >
                Reset
              </button>
            </Toolbar>
            <dl class="rhf-state">
              <For each={info.state}>
                {(item) => (
                  <div>
                    <dt>{item.key}</dt>
                    <dd>
                      <StateValue value={item.value} />
                    </dd>
                  </div>
                )}
              </For>
            </dl>
            <Show when={status()}>
              <p class="rhf-status" role="alert">
                {status()}
              </p>
            </Show>
            <Toolbar>
              <FilterInput value={query()} onInput={setQuery} label="Filter fields" />
              <select
                class="select"
                aria-label="Show"
                onChange={(event) => setFilter(event.currentTarget.value as Filter)}
              >
                <For each={filters}>
                  {([value, label]) => (
                    <option value={value} selected={value === filter()}>
                      {label()}
                    </option>
                  )}
                </For>
              </select>
            </Toolbar>
            <SplitView
              initial={0.55}
              first={
                <div class="rhf-list" tabindex="0" role="region" aria-label="Fields">
                  <Show when={rows().length} fallback={<EmptyState title={nothing()} />}>
                    <ul>
                      <For each={rows()}>
                        {(item) => (
                          <li>
                            <button
                              type="button"
                              class="rhf-row"
                              aria-pressed={selected() === item.name}
                              onClick={() => select(item.name)}
                            >
                              <span class="rhf-line">
                                <span class="rhf-field">{item.name}</span>
                                <span class="rhf-text">{item.value}</span>
                              </span>
                              <Show when={item.error}>
                                <span class="rhf-error">
                                  {[item.error!.type, item.error!.message]
                                    .filter(Boolean)
                                    .join(': ')}
                                </span>
                              </Show>
                              <Show when={FLAGS.some((flag) => item[flag])}>
                                <span class="rhf-flags">
                                  <For each={FLAGS.filter((flag) => item[flag])}>
                                    {(flag) => <span class={`rhf-flag rhf-${flag}`}>{flag}</span>}
                                  </For>
                                </span>
                              </Show>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </div>
              }
              second={
                field() && (
                  <Details
                    form={current()}
                    field={field()!}
                    version={version()}
                    element={!!element()}
                    onReveal={reveal}
                    onRun={(action) => void run(action)}
                    onClose={close}
                  />
                )
              }
            />
          </>
        )}
      </Show>
    </div>
  )
}
