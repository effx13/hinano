import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { formatBytes, formatDuration } from '@hinano/plugin-kit'
import { TrashIcon } from '@hinano/ui/icons'
import { EmptyState, Tabs } from '@hinano/ui/layout'
import { FilterInput, Toolbar, ToolbarButton, ToolbarCheckbox } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import type { HintState, LinkStatus } from './model'
import { COLORS } from './overlay'
import type { HintRow, Snapshot, Tracker } from './tracker'

const GROUP = 'hinano-prefetch'
const REVEAL = 'elements.revealObject'
const MAX_ROWS = 300

const STATES: Record<HintState, string> = {
  used: 'Used',
  ready: 'Ready',
  unused: 'Unused',
  pending: 'Pending',
  failed: 'Failed',
  declared: 'Declared',
  unknown: 'Unknown',
  unsupported: 'Ignored',
}

const STATUSES: Record<LinkStatus, string> = {
  used: 'Prefetched, visited',
  prefetched: 'Prefetched',
  candidate: 'Matches a rule',
  touched: 'Touched',
  none: 'Not prefetched',
}

const ORDER = Object.keys(STATUSES) as LinkStatus[]

const sizeOf = (row: HintRow) => {
  if (row.hidden) return 'size hidden'
  if (row.cached) return 'from cache'
  return row.size === undefined ? undefined : formatBytes(row.size)
}

const metaOf = (row: HintRow) =>
  [
    row.kind,
    row.as,
    row.eagerness,
    sizeOf(row),
    row.duration === undefined ? undefined : formatDuration(row.duration),
    row.from && `declared on ${row.from}`,
  ]
    .filter(Boolean)
    .join(', ')

function Swatch(props: { status: LinkStatus }) {
  return (
    <span
      class={props.status === 'none' ? 'prefetch-swatch prefetch-dashed' : 'prefetch-swatch'}
      style={{ 'border-color': COLORS[props.status] }}
    />
  )
}

function More(props: { total: number }) {
  return (
    <Show when={props.total > MAX_ROWS}>
      <p class="prefetch-note">{props.total - MAX_ROWS} more. Filter to see them.</p>
    </Show>
  )
}

/** The Prefetch panel UI. */
export function PrefetchPanel(props: {
  context: PluginContext
  tracker: Tracker
  objects: ObjectAccess
}) {
  const { context, tracker, objects } = props
  const [data, setData] = createStore<Snapshot>(tracker.snapshot())
  const [tab, setTab] = createSignal('prefetches')
  const [filter, setFilter] = createSignal('')
  const [overlay, setOverlay] = createSignal(tracker.overlay())
  const [status, setStatus] = createSignal('')

  const refresh = () => {
    const next = tracker.snapshot()
    setData('hints', reconcile(next.hints, { key: 'key' }))
    setData('links', reconcile(next.links, { key: 'id' }))
    setData('summary', reconcile(next.summary))
    setData('errors', reconcile(next.errors))
    setData('notes', reconcile(next.notes))
  }
  onCleanup(tracker.subscribe(refresh))

  let timer: ReturnType<typeof setInterval> | undefined
  const watch = (active: boolean) => {
    clearInterval(timer)
    tracker.setActive(active)
    if (active) timer = setInterval(refresh, 1000)
  }
  watch(true)
  onCleanup(context.ui.onVisibilityChange(watch))
  onCleanup(() => {
    watch(false)
    objects.releaseGroup(GROUP)
  })

  const reveal = async (id: number) => {
    // The command is declared by the Elements plugin, which this package does not depend on.
    const registry = context.commands as unknown as {
      has(id: string): boolean
      execute(id: string, objectId: string): Promise<void>
    }
    setStatus('')
    try {
      const element = tracker.linkOf(id)
      if (!element?.isConnected) throw new Error('The link is no longer on the page')
      if (!registry.has(REVEAL)) throw new Error('The Elements panel is not loaded')
      const objectId = objects.register(element, GROUP)
      if (!objectId) return
      try {
        await registry.execute(REVEAL, objectId)
      } finally {
        objects.release(objectId)
      }
    } catch (reason) {
      setStatus((reason as Error).message || 'Could not reveal the link')
    }
  }

  const toggleOverlay = (on: boolean) => {
    context.storage.set('overlay', on)
    tracker.setOverlay(on)
    setOverlay(on)
  }

  const has = (...texts: string[]) => {
    const query = filter().trim().toLowerCase()
    return texts.some((text) => text.toLowerCase().includes(query))
  }
  const hints = createMemo(() =>
    data.hints.filter((row) => has(row.text, row.kind, STATES[row.state])),
  )
  const links = createMemo(() =>
    data.links.filter((row) => has(row.url, row.label, STATUSES[row.status])),
  )
  const count = (value: LinkStatus) => data.links.filter((row) => row.status === value).length

  const Links = () => (
    <div class="prefetch-body" tabindex="0" role="region" aria-label="Links">
      <p class="prefetch-status" role="status">
        {status()}
      </p>
      <Show
        when={data.links.length}
        fallback={
          <EmptyState
            title="No links"
            description="This page has no links to pages of the same origin."
          />
        }
      >
        <ul class="prefetch-legend" aria-label="Link statuses">
          <For each={ORDER.filter(count)}>
            {(item) => (
              <li>
                <Swatch status={item} />
                {STATUSES[item]} {count(item)}
              </li>
            )}
          </For>
        </ul>
        <Show when={links().length} fallback={<EmptyState title="No links match the filter" />}>
          <ul class="prefetch-rows" aria-label="Links">
            <For each={links().slice(0, MAX_ROWS)}>
              {(row) => (
                <li>
                  <button
                    type="button"
                    class="prefetch-row"
                    title="Reveal in Elements panel"
                    onClick={() => void reveal(row.id)}
                  >
                    <Swatch status={row.status} />
                    <span class="prefetch-main">
                      <span class="prefetch-url">{row.url}</span>
                      <span class="prefetch-meta">
                        {STATUSES[row.status]}
                        {row.label && `: ${row.label}`}
                      </span>
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
          <More total={links().length} />
        </Show>
      </Show>
    </div>
  )

  const Prefetches = () => (
    <div class="prefetch-body" tabindex="0" role="region" aria-label="Prefetches">
      <Show
        when={data.hints.length}
        fallback={
          <EmptyState
            title="No prefetches"
            description="The page has no prefetch or preload links and no speculation rules, and has sent no prefetch requests."
          />
        }
      >
        <dl class="prefetch-summary">
          <div>
            <dt>Prefetches</dt>
            <dd>{data.summary.count}</dd>
          </div>
          <div>
            <dt>Transferred</dt>
            <dd>{formatBytes(data.summary.transferred)}</dd>
          </div>
          <div>
            <dt>Unused so far</dt>
            <dd>{formatBytes(data.summary.wasted)}</dd>
          </div>
        </dl>
      </Show>
      <For each={data.errors}>
        {(error) => <p class="prefetch-note prefetch-failed">Speculation rules: {error}.</p>}
      </For>
      <For each={data.notes}>{(note) => <p class="prefetch-note">{note}</p>}</For>
      <Show when={data.hints.length}>
        <Show
          when={hints().length}
          fallback={<EmptyState title="No prefetches match the filter" />}
        >
          <ul class="prefetch-rows" aria-label="Prefetches">
            <For each={hints().slice(0, MAX_ROWS)}>
              {(row) => (
                <li class="prefetch-row">
                  <span class="prefetch-main">
                    <span class="prefetch-url">{row.text}</span>
                    <span class="prefetch-meta">{metaOf(row)}</span>
                    <For each={row.warnings}>
                      {(warning) => <span class="prefetch-warning">{warning}</span>}
                    </For>
                  </span>
                  <span class={`prefetch-state prefetch-${row.state}`}>{STATES[row.state]}</span>
                </li>
              )}
            </For>
          </ul>
          <More total={hints().length} />
        </Show>
      </Show>
    </div>
  )

  return (
    <div class="prefetch">
      <Toolbar>
        <FilterInput value={filter()} onInput={setFilter} />
        <ToolbarCheckbox checked={overlay()} onChange={toggleOverlay}>
          Outline links
        </ToolbarCheckbox>
        <ToolbarButton label="Forget earlier pages" onClick={() => tracker.forget()}>
          <TrashIcon />
        </ToolbarButton>
      </Toolbar>
      <Tabs
        active={tab()}
        onChange={setTab}
        tabs={[
          { id: 'prefetches', label: `Prefetches (${data.summary.count})` },
          { id: 'links', label: `Links (${data.links.length})` },
        ]}
      />
      <Show when={tab() === 'links'} fallback={<Prefetches />}>
        <Links />
      </Show>
    </div>
  )
}
