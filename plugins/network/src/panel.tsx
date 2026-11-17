import { formatBytes, formatDuration } from '@noah/plugin-kit'
import { DataGrid } from '@noah/ui/data-grid'
import type { DataGridColumn } from '@noah/ui/data-grid'
import { ClearIcon, RecordIcon } from '@noah/ui/icons'
import { EmptyState } from '@noah/ui/layout'
import { SplitView } from '@noah/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton } from '@noah/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { Details } from './details'
import { CATEGORIES, categoryOf, duration, isFailed, statusLabel, typeLabel } from './format'
import type { Category } from './format'
import type { NetworkEntry, NetworkStore } from './store'

const NARROW = 600

function sizeLabel(entry: NetworkEntry): string {
  if (entry.type === 'WebSocket' || entry.type === 'EventSource')
    return `${entry.messages.length} msg`
  if (!entry.finished) return '–'
  return entry.size ? formatBytes(entry.size) : '–'
}

function timeLabel(entry: NetworkEntry): string {
  const ms = duration(entry)
  return ms === undefined ? (entry.finished ? '–' : 'pending') : formatDuration(ms)
}

function matches(entry: NetworkEntry, text: string): boolean {
  if (!text) return true
  const negate = text.startsWith('-') && text.length > 1
  const needle = negate ? text.slice(1) : text
  const hit =
    entry.url.toLowerCase().includes(needle) ||
    entry.method.toLowerCase() === needle ||
    String(entry.status ?? '') === needle
  return negate ? !hit : hit
}

/** The Network panel: a filterable request list with a details view. */
export function NetworkPanel(props: { store: NetworkStore }) {
  const store = props.store
  const [filter, setFilter] = createSignal('')
  const [category, setCategory] = createSignal<Category>('all')
  const [selectedId, setSelectedId] = createSignal<string>()
  const [width, setWidth] = createSignal(1000)
  let root!: HTMLDivElement

  onMount(() => {
    const win = root.ownerDocument.defaultView ?? window
    const update = () => setWidth(root.clientWidth || 1000)
    update()
    if (typeof win.ResizeObserver !== 'function') return
    const observer = new win.ResizeObserver(update)
    observer.observe(root)
    onCleanup(() => observer.disconnect())
  })

  const narrow = () => width() < NARROW
  const selected = () => {
    const id = selectedId()
    return id === undefined ? undefined : store.get(id)
  }

  const visible = createMemo(() => {
    const text = filter().trim().toLowerCase()
    const current = category()
    return store
      .entries()
      .filter(
        (entry) =>
          (current === 'all' || categoryOf(entry.type) === current) && matches(entry, text),
      )
  })

  const summary = createMemo(() => {
    const all = store.entries()
    const shown = visible()
    const bytes = shown.reduce((total, entry) => total + (entry.size ?? 0), 0)
    const count = shown.length === all.length ? `${all.length}` : `${shown.length} / ${all.length}`
    return `${count} requests · ${formatBytes(bytes)} transferred`
  })

  const nameColumn: DataGridColumn<NetworkEntry> = {
    id: 'name',
    title: 'Name',
    value: (entry) => entry.name,
    render: (entry) => (
      <span class="request-name" title={entry.url}>
        <Show when={entry.method !== 'GET'}>
          <span class="request-method">{entry.method}</span>
        </Show>
        {entry.name}
      </span>
    ),
  }

  const columns = createMemo((): Array<DataGridColumn<NetworkEntry>> => {
    if (selected() && !narrow()) return [nameColumn]
    const all: Array<DataGridColumn<NetworkEntry>> = [
      nameColumn,
      {
        id: 'status',
        title: 'Status',
        width: '64px',
        value: (entry) => entry.status ?? (entry.failed ? -1 : undefined),
        render: (entry) => statusLabel(entry),
      },
      {
        id: 'type',
        title: 'Type',
        width: '72px',
        value: (entry) => typeLabel(entry.type),
      },
      {
        id: 'size',
        title: 'Size',
        width: '76px',
        align: 'end',
        value: (entry) => entry.size,
        render: (entry) => sizeLabel(entry),
      },
      {
        id: 'time',
        title: 'Time',
        width: '64px',
        align: 'end',
        value: (entry) => duration(entry),
        render: (entry) => timeLabel(entry),
      },
    ]
    return width() < 460 ? all.filter((column) => column.id !== 'type') : all
  })

  const list = (
    <DataGrid
      columns={columns()}
      rows={visible()}
      rowKey={(entry) => entry.id}
      selected={selectedId()}
      onSelect={(entry) => setSelectedId(entry.id === selectedId() ? undefined : entry.id)}
      rowClass={(entry) => (isFailed(entry) ? 'failed' : entry.finished ? undefined : 'pending')}
      empty={
        <EmptyState
          title={store.entries().length ? 'No matching requests' : 'Recording network activity…'}
          description={store.entries().length ? undefined : 'Requests the page makes show up here.'}
        />
      }
    />
  )

  const details = createMemo(() => {
    const entry = selected()
    return entry ? (
      <Details entry={entry} store={store} narrow={narrow()} onClose={() => setSelectedId()} />
    ) : (
      false
    )
  })

  const clear = () => {
    setSelectedId()
    store.clear()
  }

  return (
    <div class="network" ref={root}>
      <Show when={!(narrow() && selected())}>
        <Toolbar>
          <ToolbarButton
            label={store.recording() ? 'Stop recording' : 'Record network log'}
            active={store.recording()}
            class="icon-button record"
            onClick={() => store.setRecording(!store.recording())}
          >
            <RecordIcon />
          </ToolbarButton>
          <ToolbarButton label="Clear network log" onClick={clear}>
            <ClearIcon />
          </ToolbarButton>
          <FilterInput
            value={filter()}
            onInput={setFilter}
            placeholder="Filter"
            label="Filter requests"
          />
        </Toolbar>
        <div class="chips" role="radiogroup" aria-label="Request types">
          <For each={CATEGORIES}>
            {(item) => (
              <button
                type="button"
                role="radio"
                class="chip"
                aria-checked={category() === item.id}
                onClick={() => setCategory(item.id)}
              >
                {item.label}
              </button>
            )}
          </For>
        </div>
      </Show>
      <div class="network-body">
        <Show
          when={narrow() && selected()}
          fallback={<SplitView direction="auto" first={list} second={details()} initial={0.62} />}
        >
          {details()}
        </Show>
      </div>
      <Show when={!(narrow() && selected())}>
        <div class="network-summary">
          {summary()}
          <Show when={!store.recording()}>
            <span class="paused"> · recording paused</span>
          </Show>
        </div>
      </Show>
    </div>
  )
}
