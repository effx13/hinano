import { DataGrid } from '@hinano/ui/data-grid'
import type { DataGridColumn } from '@hinano/ui/data-grid'
import { CloseIcon, PlusIcon, RefreshIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createEffect, createMemo, createSignal, on, Show, untrack } from 'solid-js'
import { ConfirmButton, createTask, Notice } from './common'

export interface Entry {
  key: string
  value: string
  /** Identifies the entry when several can share a key. Defaults to the key. */
  id?: string
}

const idOf = (entry: Entry | undefined) => entry && (entry.id ?? entry.key)

export interface EntriesViewProps {
  entries: readonly Entry[]
  /** Singular noun for buttons, such as "item" or "cookie". */
  noun: string
  keyLabel: string
  note?: JSX.Element
  /** Extra form fields shown in the editor, such as cookie attributes. */
  fields?: (entry: Entry | undefined) => JSX.Element
  onRefresh: () => void
  onSave: (entry: Entry, previous: Entry | undefined) => Promise<void>
  onDelete: (entry: Entry) => Promise<void>
  /** Removes the entries the filter left, or everything when there is no filter. */
  onClear: (filtered: readonly Entry[] | undefined) => Promise<void>
}

function urlDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function parseJson(value: string): unknown {
  if (!/^\s*[[{]/.test(value)) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function EntryEditor(props: {
  entry: Entry | undefined
  noun: string
  keyLabel: string
  fields?: (entry: Entry | undefined) => JSX.Element
  onSave: (entry: Entry) => Promise<void>
  onDelete: () => Promise<void>
  onClose: () => void
}) {
  const [key, setKey] = createSignal('')
  const [value, setValue] = createSignal('')
  const [dirty, setDirty] = createSignal(false)
  const [error, attempt] = createTask()

  createEffect(
    on(
      () => idOf(props.entry),
      () => {
        setKey(props.entry?.key ?? '')
        setValue(props.entry?.value ?? '')
        setDirty(false)
        attempt(() => undefined)
      },
    ),
  )

  createEffect(
    on(
      () => props.entry?.value,
      (current) => {
        if (!dirty() && current !== undefined) setValue(current)
      },
    ),
  )

  const decoded = createMemo(() => urlDecode(props.entry?.value ?? ''))
  const json = createMemo(() => parseJson(props.entry?.value ?? '') ?? parseJson(decoded()))

  const extra = createMemo(
    on(
      () => idOf(props.entry),
      () => untrack(() => props.fields?.(props.entry)),
    ),
  )

  const run = (action: () => Promise<void>) =>
    attempt(async () => {
      await action()
      setDirty(false)
    })

  const edit =
    (setter: (text: string) => void) => (event: { currentTarget: { value: string } }) => {
      setter(event.currentTarget.value)
      setDirty(true)
    }

  return (
    <form
      class="rs-editor"
      onSubmit={(event) => {
        event.preventDefault()
        run(() => props.onSave({ key: key(), value: value() }))
      }}
    >
      <div class="rs-editor-head">
        <span class="rs-trail">{props.entry ? `Edit ${props.noun}` : `New ${props.noun}`}</span>
        <button type="button" class="icon-button" aria-label="Close editor" onClick={props.onClose}>
          <CloseIcon />
        </button>
      </div>
      <label class="rs-field">
        <span>{props.keyLabel}</span>
        <input
          class="rs-input"
          name="key"
          value={key()}
          required
          autocapitalize="off"
          autocomplete="off"
          spellcheck={false}
          onInput={edit(setKey)}
        />
      </label>
      <label class="rs-field">
        <span>Value</span>
        <textarea
          class="rs-input"
          name="value"
          rows={4}
          value={value()}
          autocapitalize="off"
          autocomplete="off"
          spellcheck={false}
          onInput={edit(setValue)}
        />
      </label>
      {extra()}
      <Notice text={error()} />
      <div class="rs-actions">
        <button type="submit" class="button rs-primary">
          Save
        </button>
        <Show when={props.entry}>
          <ConfirmButton label="Delete" onConfirm={() => run(props.onDelete)} />
        </Show>
      </div>
      <Show
        when={json() !== undefined}
        fallback={
          <Show when={props.entry && decoded() !== props.entry.value}>
            <div class="rs-json">
              <div class="muted">URL-decoded</div>
              {decoded()}
            </div>
          </Show>
        }
      >
        <div class="rs-json">
          <JsonTree value={json()} expandDepth={2} />
        </div>
      </Show>
    </form>
  )
}

/** Filterable key/value table with an editor, used for web storage and cookies. */
export function EntriesView(props: EntriesViewProps) {
  const [filter, setFilter] = createSignal('')
  const [selected, setSelected] = createSignal<string>()
  const [adding, setAdding] = createSignal(false)
  const [error, run] = createTask()

  const visible = createMemo(() => {
    const text = filter().toLowerCase()
    return props.entries
      .filter((entry) => `${entry.key}\n${entry.value}`.toLowerCase().includes(text))
      .sort((a, b) => (a.key > b.key ? 1 : -1))
  })

  const current = createMemo(() => {
    const id = selected()
    return (
      props.entries.find((entry) => idOf(entry) === id) ??
      props.entries.find((entry) => entry.key === id)
    )
  })

  const editing = () => adding() || current() !== undefined

  const columns: Array<DataGridColumn<Entry>> = [
    { id: 'key', title: props.keyLabel, width: '38%', value: (entry) => entry.key },
    { id: 'value', title: 'Value', value: (entry) => entry.value },
  ]

  const close = () => {
    setSelected(undefined)
    setAdding(false)
  }

  const save = async (entry: Entry) => {
    await props.onSave(entry, adding() ? undefined : current())
    setAdding(false)
    if (current()?.key !== entry.key) setSelected(entry.key)
  }

  const remove = async () => {
    const entry = current()
    if (!entry) return
    await props.onDelete(entry)
    close()
  }

  const clear = () =>
    run(async () => {
      await props.onClear(filter() ? visible() : undefined)
      close()
    })

  return (
    <div class="rs-view">
      <Toolbar>
        <ToolbarButton label="Refresh" onClick={() => props.onRefresh()}>
          <RefreshIcon />
        </ToolbarButton>
        <ToolbarButton
          label={`Add ${props.noun}`}
          onClick={() => {
            setSelected(undefined)
            setAdding(true)
          }}
        >
          <PlusIcon />
        </ToolbarButton>
        <FilterInput value={filter()} onInput={setFilter} />
        <ConfirmButton
          label="Clear"
          confirm={filter() ? `Clear ${visible().length}?` : 'Clear all?'}
          onConfirm={clear}
        />
      </Toolbar>
      <Notice text={error()} />
      {props.note}
      <div class="rs-body">
        <SplitView
          initial={0.55}
          first={
            <DataGrid
              columns={columns}
              rows={visible()}
              rowKey={(entry) => idOf(entry)!}
              selected={adding() ? undefined : idOf(current())}
              onSelect={(entry) => {
                setAdding(false)
                setSelected(idOf(entry))
              }}
              empty={
                <EmptyState
                  title={filter() ? 'No matches' : `No ${props.noun}s`}
                  description={filter() ? undefined : `Tap + to add one.`}
                />
              }
            />
          }
          second={
            editing() && (
              <EntryEditor
                entry={adding() ? undefined : current()}
                noun={props.noun}
                keyLabel={props.keyLabel}
                fields={props.fields}
                onSave={save}
                onDelete={remove}
                onClose={close}
              />
            )
          }
        />
      </div>
    </div>
  )
}
