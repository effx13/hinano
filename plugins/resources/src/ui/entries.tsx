import { DataGrid } from '@hinano/ui/data-grid'
import type { DataGridColumn } from '@hinano/ui/data-grid'
import { CloseIcon, PlusIcon, RefreshIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createEffect, createMemo, createSignal, on, Show, untrack } from 'solid-js'
import { ConfirmButton, errorMessage, Notice } from './common'

export interface Entry {
  key: string
  value: string
}

export interface EntriesViewProps {
  entries: readonly Entry[]
  /** Singular noun for buttons, such as "item" or "cookie". */
  noun: string
  keyLabel: string
  note?: JSX.Element
  /** Extra form fields shown in the editor, such as cookie attributes. */
  fields?: (entry: Entry | undefined) => JSX.Element
  onRefresh: () => void
  onSave: (entry: Entry, previousKey: string | undefined) => Promise<void>
  onDelete: (key: string) => Promise<void>
  onClear: () => Promise<void>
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
  const [error, setError] = createSignal('')

  createEffect(
    on(
      () => props.entry?.key,
      () => {
        setKey(props.entry?.key ?? '')
        setValue(props.entry?.value ?? '')
        setDirty(false)
        setError('')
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

  const json = createMemo(() => parseJson(props.entry?.value ?? ''))

  const extra = createMemo(
    on(
      () => props.entry?.key,
      () => untrack(() => props.fields?.(props.entry)),
    ),
  )

  const run = async (action: () => Promise<void>) => {
    try {
      setError('')
      await action()
      setDirty(false)
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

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
        <span class="rs-editor-title">
          {props.entry ? `Edit ${props.noun}` : `New ${props.noun}`}
        </span>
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
          class="rs-input rs-textarea"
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
      <Show when={json() !== undefined}>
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
  const [error, setError] = createSignal('')

  const visible = createMemo(() => {
    const text = filter().toLowerCase()
    if (!text) return props.entries
    return props.entries.filter(
      (entry) => entry.key.toLowerCase().includes(text) || entry.value.toLowerCase().includes(text),
    )
  })

  const current = createMemo(() => {
    const key = selected()
    return key === undefined ? undefined : props.entries.find((entry) => entry.key === key)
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
    await props.onSave(entry, adding() ? undefined : selected())
    setAdding(false)
    setSelected(entry.key)
  }

  const remove = async () => {
    const key = selected()
    if (key === undefined) return
    await props.onDelete(key)
    close()
  }

  const clear = async () => {
    try {
      setError('')
      await props.onClear()
      close()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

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
        <ConfirmButton label="Clear" confirm="Clear all?" onConfirm={clear} class="rs-clear" />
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
              rowKey={(entry) => entry.key}
              selected={adding() ? undefined : selected()}
              onSelect={(entry) => {
                setAdding(false)
                setSelected(entry.key)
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
