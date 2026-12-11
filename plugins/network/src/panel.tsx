import { formatBytes } from '@hinano/plugin-kit'
import { DataGrid } from '@hinano/ui/data-grid'
import type { DataGridColumn } from '@hinano/ui/data-grid'
import { ClearIcon, DownloadIcon, RecordIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { Details } from './details'
import {
  CATEGORIES,
  categoryOf,
  duration,
  isFailed,
  statusLabel,
  timeLabel,
  typeLabel,
} from './format'
import { parseFilter } from './filter'
import type { Category } from './format'
import { toHar } from './har'
import type { NetworkEntry, NetworkStore } from './store'

const NARROW = 600

function sizeLabel(entry: NetworkEntry): string {
  if (entry.type === 'WebSocket' || entry.type === 'EventSource')
    return `${entry.messages.length} msg`
  if (!entry.finished) return '–'
  if (entry.cached) return '(cache)'
  return entry.size ? formatBytes(entry.size) : '–'
}

const column = (
  title: string,
  width: string,
  value: DataGridColumn<NetworkEntry>['value'],
  render?: DataGridColumn<NetworkEntry>['render'],
  align?: 'end',
): DataGridColumn<NetworkEntry> => ({ id: title, title, width, value, render, align })

function sum(entries: NetworkEntry[], size: (entry: NetworkEntry) => number | undefined): string {
  return formatBytes(entries.reduce((total, entry) => total + (size(entry) ?? 0), 0))
}

async function exportHar(entries: NetworkEntry[], store: NetworkStore) {
  const har = JSON.stringify(await toHar(entries, store), null, 2)
  const url = URL.createObjectURL(new Blob([har], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${location.hostname}.har`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function NetworkPanel(props: { store: NetworkStore }) {
  const store = props.store
  const [filter, setFilter] = createSignal('')
  const [category, setCategory] = createSignal<Category>('All')
  const { selected: selectedId, select: setSelectedId } = store
  const [width, setWidth] = createSignal(1000)
  let root!: HTMLDivElement

  onMount(() => {
    const update = () => setWidth(root.clientWidth || 1000)
    update()
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(update)
    observer.observe(root)
    onCleanup(() => observer.disconnect())
  })

  const narrow = () => width() < NARROW
  const selected = () => {
    const id = selectedId()
    return id ? store.get(id) : undefined
  }

  const visible = createMemo(() => {
    const matches = parseFilter(filter())
    const current = category()
    return store
      .entries()
      .filter(
        (entry) => (current === 'All' || categoryOf(entry.type) === current) && matches(entry),
      )
  })

  const summary = createMemo(() => {
    const all = store.entries()
    const shown = visible()
    const count = shown.length === all.length ? `${all.length}` : `${shown.length} / ${all.length}`
    return [
      `${count} requests`,
      `${sum(shown, (entry) => (entry.cached ? 0 : entry.size))} transferred`,
      `${sum(shown, (entry) => entry.decodedSize ?? entry.size)} resources`,
    ].join(' · ')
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
    const all = [
      nameColumn,
      column(
        'Status',
        '64px',
        (entry) => entry.status ?? (entry.failed ? -1 : undefined),
        statusLabel,
      ),
      column('Type', '72px', (entry) => typeLabel(entry.type)),
      column('Size', '76px', (entry) => entry.size, sizeLabel, 'end'),
      column('Time', '64px', duration, timeLabel, 'end'),
    ]
    return width() < 460 ? all.filter(({ id }) => id !== 'Type') : all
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
      <Show when={!narrow() || !selected()} fallback={<div class="network-body">{details()}</div>}>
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
          <ToolbarButton
            label="Export HAR (sanitized)"
            disabled={!visible().length}
            onClick={() => void exportHar(visible(), store)}
          >
            <DownloadIcon />
          </ToolbarButton>
        </Toolbar>
        <div class="chips" role="radiogroup" aria-label="Request types">
          <For each={CATEGORIES}>
            {(item) => (
              <button
                type="button"
                role="radio"
                class="chip"
                aria-checked={category() === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            )}
          </For>
        </div>
        <div class="network-body">
          <SplitView direction="auto" first={list} second={details()} initial={0.62} />
        </div>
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
