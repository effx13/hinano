import type { PluginContext } from '@hinano/plugin-kit'
import { formatDuration, formatTime } from '@hinano/plugin-kit'
import { RefreshIcon, TrashIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState, KeyValueList, Section, Tabs } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSpacer } from '@hinano/ui/toolbar'
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  on,
  onCleanup,
  Show,
  Switch,
} from 'solid-js'
import { kindOf, nameOf, stateOf, stripPrefix } from './entry'
import type { SwrChange, SwrTrack } from './entry'
import type { SwrMonitor, WatchedCache } from './monitor'

type Tab = 'data' | 'key' | 'history'

const SWEEP_MS = 1000

const CHANGES: Record<SwrChange['kind'], string> = {
  updated: 'New data',
  unchanged: 'Same data',
  error: 'Error',
  mutated: 'Set without a request',
}

const clock = (time: number) => formatTime(time).slice(0, 8)

function ErrorView(props: { error: unknown }) {
  return (
    <div class="swr-error">
      <Show when={props.error instanceof Error} fallback={<JsonTree value={props.error} />}>
        <div>{String(props.error)}</div>
        <Show when={Object.keys(props.error as Error).length}>
          <JsonTree value={props.error} />
        </Show>
      </Show>
    </div>
  )
}

function Detail(props: {
  id: string
  track: SwrTrack | undefined
  version: number
  monitor: SwrMonitor
  watched: WatchedCache
}) {
  const [tab, setTab] = createSignal<Tab>('data')
  const [note, setNote] = createSignal('')

  const entry = createMemo(() => (props.version, props.track?.entry ?? {}))
  const data = createMemo(() => entry().data)
  const error = createMemo(() => entry().error)
  const argument = createMemo(() => entry()._k)
  const changes = createMemo(() => (props.version, props.track?.changes.slice().reverse() ?? []))
  const updatedAt = () => (props.version, props.track?.updatedAt)

  createEffect(
    on(
      () => props.id,
      () => setNote(''),
      { defer: true },
    ),
  )

  const pages = () => {
    const value = data()
    return entry()._l ?? (Array.isArray(value) ? value.length : undefined)
  }

  const revalidate = () =>
    setNote(
      props.monitor.revalidate(props.watched, props.id)
        ? ''
        : 'Nothing was fetched: no mounted component fetches this key.',
    )
  const remove = async () => {
    const id = props.id
    const refetching = await props.monitor.remove(props.watched, id)
    if (refetching && id === props.id) setNote('Deleted. A mounted component fetched it again.')
  }

  return (
    <div class="swr-detail">
      <div class="swr-head">
        <Tabs
          tabs={[
            { id: 'data', label: 'Data' },
            { id: 'key', label: 'Key' },
            { id: 'history', label: 'History' },
          ]}
          active={tab()}
          onChange={(id) => setTab(id as Tab)}
        />
        <ToolbarSpacer />
        <ToolbarButton label="Revalidate" onClick={revalidate}>
          <RefreshIcon />
        </ToolbarButton>
        <ToolbarButton label="Delete cache entry" onClick={() => void remove()}>
          <TrashIcon />
        </ToolbarButton>
      </div>
      <div class="swr-note" role="status">
        {note()}
      </div>
      <div class="swr-body">
        <Switch>
          <Match when={tab() === 'data'}>
            <Show when={error() !== undefined}>
              <ErrorView error={error()} />
            </Show>
            <Show when={data() !== undefined} fallback={<div class="muted">No data.</div>}>
              <JsonTree value={data()} expandDepth={2} />
            </Show>
          </Match>
          <Match when={tab() === 'key'}>
            <KeyValueList
              items={[
                ['Cache key', props.id],
                ['Validating', entry().isValidating ? 'yes' : 'no'],
                ['Loading', entry().isLoading ? 'yes' : 'no'],
                ...(kindOf(props.id) === 'infinite' ? [['Pages', pages()] as const] : []),
                ['Updated', updatedAt() ? clock(updatedAt()!) : undefined],
              ]}
            />
            <Show when={typeof argument() === 'object' && argument()}>
              <div class="swr-arguments">
                <Section title="Arguments">
                  <JsonTree value={argument()} expandDepth={2} />
                </Section>
              </div>
            </Show>
          </Match>
          <Match when={tab() === 'history'}>
            <Show
              when={changes().length}
              fallback={<div class="muted">No requests since the panel was loaded.</div>}
            >
              <ul class="swr-history">
                <For each={changes()}>
                  {(change) => (
                    <li classList={{ 'swr-failed': change.kind === 'error' }}>
                      <span class="swr-time">{formatTime(change.time)}</span>
                      <span class="swr-kind">{CHANGES[change.kind]}</span>
                      <Show when={change.duration !== undefined}>
                        <span class="swr-time">{formatDuration(change.duration!)}</span>
                      </Show>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </Match>
        </Switch>
      </div>
    </div>
  )
}

function Keys(props: {
  watched: WatchedCache
  version: number
  filter: string
  monitor: SwrMonitor
}) {
  const [selected, setSelected] = createSignal<string>()

  const track = (key: string) => (props.version, props.watched.tracks.get(key))
  // The entry of an infinite key lacks its arguments, the one of its first page has them.
  const nameFor = (key: string) => nameOf(key, (track(stripPrefix(key)) ?? track(key))?.entry._k)

  const all = createMemo(() => (props.version, [...props.watched.tracks.keys()]))
  const keys = createMemo(() => {
    const query = props.filter.trim().toLowerCase()
    if (!query) return all()
    return all().filter((key) => `${key}\n${nameFor(key)}`.toLowerCase().includes(query))
  })
  const current = () => {
    const key = selected()
    return key === undefined ? undefined : track(key)
  }

  return (
    <SplitView
      first={
        <Show
          when={keys().length}
          fallback={
            <EmptyState title={all().length ? 'No keys match the filter' : 'This cache is empty'} />
          }
        >
          <ul class="swr-list" aria-label="Keys">
            <For each={keys()}>
              {(key) => {
                const state = () => stateOf(track(key)?.entry ?? {})
                const kind = kindOf(key)
                return (
                  <li>
                    <button
                      type="button"
                      class="swr-row"
                      aria-current={selected() === key}
                      onClick={() => setSelected(selected() === key ? undefined : key)}
                    >
                      <span class={`swr-dot swr-dot-${state()}`} aria-hidden="true" />
                      <span class="swr-name">{nameFor(key)}</span>
                      <Show when={kind !== 'key'}>
                        <span class="swr-tag">{kind}</span>
                      </Show>
                      <span class="swr-meta">
                        <span>{state()}</span>
                        <Show when={track(key)?.updatedAt}>
                          {(time) => <span class="swr-time">{clock(time())}</span>}
                        </Show>
                      </span>
                    </button>
                  </li>
                )
              }}
            </For>
          </ul>
        </Show>
      }
      second={
        !!current() && (
          <Detail
            id={selected()!}
            track={current()}
            version={props.version}
            monitor={props.monitor}
            watched={props.watched}
          />
        )
      }
    />
  )
}

export function SwrPanel(props: { context: PluginContext; monitor: SwrMonitor | undefined }) {
  const { ui } = props.context
  const [version, setVersion] = createSignal(0)
  const [chosen, setChosen] = createSignal<number>()
  const [filter, setFilter] = createSignal('')
  const [active, setActive] = createSignal(ui.isActive())

  const refresh = () => setVersion((value) => value + 1)

  onCleanup(ui.onVisibilityChange(setActive))
  createEffect(() => {
    const monitor = props.monitor
    if (!monitor || !active()) return
    monitor.sweep()
    refresh()
    onCleanup(monitor.subscribe(refresh))
    const timer = setInterval(() => monitor.sweep(), SWEEP_MS)
    onCleanup(() => clearInterval(timer))
  })

  const caches = createMemo(() => (version(), props.monitor?.caches() ?? []))
  const watched = createMemo(() => caches().find(({ id }) => id === chosen()) ?? caches()[0])

  return (
    <div class="swr">
      <Show
        when={props.monitor}
        fallback={
          <EmptyState
            title="The SWR hook is not installed"
            description="hinano has to load before SWR. Put the hinano script first in <head>, or use the bundler plugin, and keep the swr hook on under Settings › Early hooks."
          />
        }
      >
        {(monitor) => (
          <Show
            when={watched()}
            keyed
            fallback={
              <EmptyState
                title="No SWR cache seen"
                description="Keys show up when a component calls useSWR. If the app already uses SWR, it loaded before hinano: put the hinano script first in <head>, or use the bundler plugin."
              />
            }
          >
            {(item) => (
              <>
                <Toolbar>
                  <Show when={caches().length > 1}>
                    <select
                      class="select"
                      aria-label="Cache"
                      onChange={(event) => setChosen(Number(event.currentTarget.value))}
                    >
                      <For each={caches()}>
                        {({ id, tracks }) => (
                          <option value={id} selected={id === item.id}>
                            {`Cache ${id} (${(version(), tracks.size)})`}
                          </option>
                        )}
                      </For>
                    </select>
                  </Show>
                  <FilterInput value={filter()} onInput={setFilter} placeholder="Filter keys" />
                </Toolbar>
                <div class="swr-main">
                  <Keys watched={item} version={version()} filter={filter()} monitor={monitor()} />
                </div>
              </>
            )}
          </Show>
        )}
      </Show>
    </div>
  )
}
