import { copyText } from '@hinano/plugin-kit'
import type { UiApi } from '@hinano/plugin-kit'
import { CopyIcon, Icon, InspectIcon, PauseIcon, PlayIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState, Section, Tabs } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton, ToolbarCheckbox } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Index, Match, onCleanup, Show, Switch } from 'solid-js'
import {
  createByteMeter,
  createFpsMeter,
  extentOf,
  formatClock,
  formatRanges,
  isSeekable,
  mediaSessionRows,
  nameOf,
  sectionsOf,
  stateOf,
  toRanges,
} from './model'
import type { MediaExtra, MediaRange, MediaRow } from './model'
import { FREQUENT } from './recorder'
import type { MediaRecord, MediaRecorderHandle } from './recorder'

/** Shows an element in the Elements panel, or rejects with the reason it cannot. */
export type Reveal = (element: Element) => Promise<void>

const POLL_MS = 500
const DEEP_SCAN_EVERY = 4
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4]

const TABS = [
  { id: 'properties', label: 'Properties' },
  { id: 'events', label: 'Events' },
  { id: 'messages', label: 'Messages' },
] as const

type Tab = (typeof TABS)[number]['id']

const stamp = (ms: number) => `${(ms / 1000).toFixed(2)}s`

function VolumeIcon(props: { muted: boolean }) {
  return (
    <Icon>
      <path d="M4 9v6h4l5 4V5L8 9z" />
      <path
        d={
          props.muted
            ? 'm17 9.5 5 5M22 9.5l-5 5'
            : 'M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12'
        }
      />
    </Icon>
  )
}

function Rows(props: { items: readonly MediaRow[] }) {
  return (
    <dl class="kv">
      <Index each={props.items}>
        {(row) => (
          <>
            <dt>{row()[0]}</dt>
            <dd>{row()[1]}</dd>
          </>
        )}
      </Index>
    </dl>
  )
}

function RangeBar(props: {
  label: string
  ranges: readonly MediaRange[]
  extent: number
  position: number
}) {
  const percent = (value: number) =>
    props.extent > 0 ? `${Math.min(100, Math.max(0, (value / props.extent) * 100))}%` : '0%'
  return (
    <div class="media-range">
      <span>{props.label}</span>
      <span class="media-range-text">{formatRanges(props.ranges)}</span>
      <span class="media-range-bar" aria-hidden="true">
        <Index each={props.ranges}>
          {(range) => (
            <span
              class="media-range-part"
              style={{
                left: percent(range()[0]),
                width: percent(Math.min(range()[1], props.extent) - range()[0]),
              }}
            />
          )}
        </Index>
        <span class="media-range-head" style={{ left: percent(props.position) }} />
      </span>
    </div>
  )
}

/** The Media panel UI. Recording is done by the {@link MediaRecorderHandle}. */
export function MediaPanel(props: {
  ui: Pick<UiApi, 'onVisibilityChange'>
  recorder: MediaRecorderHandle
  reveal: Reveal
}) {
  const { recorder } = props
  const framesPerSecond = createFpsMeter()
  const audioRate = createByteMeter('Audio')
  const videoRate = createByteMeter('Video')
  const [tick, setTick] = createSignal(0)
  const [chosen, setChosen] = createSignal<number>()
  const [tab, setTab] = createSignal<Tab>('properties')
  const [filter, setFilter] = createSignal('')
  const [frequent, setFrequent] = createSignal(false)
  const [status, setStatus] = createSignal('')
  let rates: Pick<MediaExtra, 'fps' | 'audioBytes' | 'videoBytes'> = {}
  let polls = 0

  const live = <T,>(read: () => T): T => (tick(), read())
  const records = createMemo(() => live(() => recorder.list().slice()))
  const record = createMemo(() => records().find(({ id }) => id === chosen()) ?? records()[0])

  const update = () => setTick((value) => value + 1)
  let pending: ReturnType<typeof setTimeout> | undefined
  const updateSoon = () => {
    pending ??= setTimeout(() => {
      pending = undefined
      update()
    }, 200)
  }
  const refresh = () => {
    recorder.scan(polls++ % DEEP_SCAN_EVERY === 0)
    const el = record()?.element()
    const now = performance.now()
    rates = el
      ? {
          fps: framesPerSecond(el, now),
          audioBytes: audioRate(el, now),
          videoBytes: videoRate(el, now),
        }
      : {}
    update()
  }

  let stop: (() => void) | undefined
  const run = (active: boolean) => {
    stop?.()
    stop = undefined
    clearTimeout(pending)
    pending = undefined
    if (!active) return
    const timer = setInterval(refresh, POLL_MS)
    const off = recorder.subscribe(updateSoon)
    stop = () => {
      clearInterval(timer)
      off()
    }
    refresh()
  }
  run(true)
  onCleanup(props.ui.onVisibilityChange(run))
  onCleanup(() => run(false))

  const select = (id: number) => {
    setChosen(id)
    setStatus('')
    refresh()
  }

  const attempt = (action: () => unknown) => {
    const failed = (reason: unknown) => setStatus((reason as Error).message || 'That did not work')
    setStatus('')
    try {
      const result = action()
      if (result instanceof Promise) result.catch(failed)
    } catch (reason) {
      failed(reason)
    }
    update()
  }

  const sections = (el: HTMLMediaElement) =>
    sectionsOf(el, {
      ...rates,
      mediaSource: recorder.mediaSource(el.currentSrc),
      bufferType: recorder.bufferType,
    })

  const copyInfo = async (item: MediaRecord, el: HTMLMediaElement, button: Element) => {
    const { kind, events, messages } = item
    const ranges = (['buffered', 'seekable', 'played'] as const).map((name): MediaRow => [
      name,
      formatRanges(toRanges(el[name])),
    ])
    const info = {
      page: location.href,
      kind,
      properties: sections(el),
      ranges,
      messages: messages.map(({ time, level, text }) => `${stamp(time)} ${level}: ${text}`),
      events: events.map(({ time, type, position, detail, count }) =>
        `${stamp(time)} ${type}${count > 1 ? ` ×${count}` : ''} at ${formatClock(position)} ${detail}`.trim(),
      ),
    }
    const copied = await copyText(JSON.stringify(info, null, 2), button.getRootNode() as ShadowRoot)
    setStatus(copied ? 'Player info copied' : 'Copy failed')
  }

  const Row = (own: { item: MediaRecord; el: HTMLMediaElement }) => {
    const errors = () =>
      live(() => own.item.messages.filter(({ level }) => level === 'error').length)
    const state = () => live(() => stateOf(own.el))
    const times = () =>
      live(() => `${formatClock(own.el.currentTime)} / ${formatClock(own.el.duration)}`)
    return (
      <li>
        <button
          type="button"
          class="media-row"
          aria-pressed={record() === own.item}
          onClick={() => select(own.item.id)}
        >
          <span class="media-line">
            <span class="media-kind">{own.item.kind}</span>
            <span class="media-name">{live(() => nameOf(own.el))}</span>
            <Show when={errors()}>
              <span class="media-errors">
                {errors()} {errors() === 1 ? 'error' : 'errors'}
              </span>
            </Show>
          </span>
          <span class="media-meta">
            <span
              classList={{
                'media-playing': state() === 'Playing',
                'media-errors': state() === 'Error',
              }}
            >
              {state()}
            </span>
            {` · ${times()}`}
            {live(() => own.el.isConnected) ? '' : ' · not in the page'}
          </span>
        </button>
      </li>
    )
  }

  const Controls = (own: { item: MediaRecord; el: HTMLMediaElement }) => {
    const paused = () => live(() => own.el.paused)
    const muted = () => live(() => own.el.muted)
    const rate = () => live(() => own.el.playbackRate)
    const speeds = createMemo(() =>
      SPEEDS.includes(rate()) ? SPEEDS : [...SPEEDS, rate()].sort((a, b) => a - b),
    )
    return (
      <Toolbar class="media-controls">
        <ToolbarButton
          label={paused() ? 'Play' : 'Pause'}
          onClick={() => attempt(() => (own.el.paused ? own.el.play() : own.el.pause()))}
        >
          <Show when={paused()} fallback={<PauseIcon />}>
            <PlayIcon />
          </Show>
        </ToolbarButton>
        <ToolbarButton
          label="Mute"
          active={muted()}
          onClick={() => attempt(() => (own.el.muted = !own.el.muted))}
        >
          <VolumeIcon muted={muted()} />
        </ToolbarButton>
        <input
          type="range"
          class="media-seek"
          aria-label="Seek"
          min="0"
          max={live(() => extentOf(own.el)) || 1}
          step="0.01"
          disabled={!live(() => isSeekable(own.el))}
          value={live(() => own.el.currentTime)}
          aria-valuetext={live(() => formatClock(own.el.currentTime))}
          onInput={(event) => {
            const value = event.currentTarget.valueAsNumber
            attempt(() => (own.el.currentTime = value))
          }}
        />
        <select
          class="select"
          aria-label="Speed"
          onChange={(event) => {
            const value = Number(event.currentTarget.value)
            attempt(() => (own.el.playbackRate = value))
          }}
        >
          <For each={speeds()}>
            {(speed) => (
              <option value={speed} selected={speed === rate()}>
                {speed}×
              </option>
            )}
          </For>
        </select>
        <ToolbarButton
          label="Reveal in Elements"
          disabled={!live(() => own.el.isConnected)}
          onClick={() => attempt(() => props.reveal(own.el))}
        >
          <InspectIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Copy player info"
          onClick={(event) => void copyInfo(own.item, own.el, event.currentTarget)}
        >
          <CopyIcon />
        </ToolbarButton>
      </Toolbar>
    )
  }

  const Properties = (own: { el: HTMLMediaElement }) => {
    const shown = createMemo(() => live(() => sections(own.el)))
    const ranges = createMemo(() =>
      live(() => ({
        extent: extentOf(own.el),
        position: own.el.currentTime,
        lists: [
          { label: 'Buffered', list: toRanges(own.el.buffered) },
          { label: 'Seekable', list: toRanges(own.el.seekable) },
          { label: 'Played', list: toRanges(own.el.played) },
        ],
      })),
    )
    const session = createMemo(() => live(mediaSessionRows))
    return (
      <>
        <div class="media-ranges">
          <Index each={ranges().lists}>
            {(item) => (
              <RangeBar
                label={item().label}
                ranges={item().list}
                extent={ranges().extent}
                position={ranges().position}
              />
            )}
          </Index>
        </div>
        <Index each={shown()}>
          {(section) => (
            <Section title={section().title}>
              <Rows items={section().rows} />
            </Section>
          )}
        </Index>
        <Show when={session().length}>
          <Section title="Media session">
            <Rows items={session()} />
          </Section>
        </Show>
      </>
    )
  }

  const Events = (own: { item: MediaRecord }) => {
    const shown = createMemo(() => {
      const query = filter().trim().toLowerCase()
      return live(() => own.item.events)
        .filter(
          ({ type, detail }) =>
            (frequent() || !FREQUENT.includes(type)) &&
            (!query || `${type} ${detail}`.toLowerCase().includes(query)),
        )
        .reverse()
    })
    return (
      <Show
        when={shown().length}
        fallback={
          <EmptyState
            title="No events"
            description={
              live(() => own.item.events.length)
                ? 'The filter hides every event.'
                : 'This player has not fired any events since they were cleared or the Media plugin loaded.'
            }
          />
        }
      >
        <ol class="media-log">
          <For each={shown()}>
            {(event) => (
              <li class="media-entry">
                <span class="media-time">{stamp(event.time)}</span>
                <span classList={{ 'media-errors': event.type === 'error' }}>
                  {event.type}
                  <span class="muted">
                    {event.count > 1 ? ` ×${event.count}` : ''}
                    {event.detail && ` ${event.detail}`}
                  </span>
                </span>
                <span class="media-time">{formatClock(event.position)}</span>
              </li>
            )}
          </For>
        </ol>
      </Show>
    )
  }

  const Messages = (own: { item: MediaRecord }) => {
    const shown = createMemo(() =>
      live(() => own.item.messages)
        .slice()
        .reverse(),
    )
    return (
      <Show
        when={shown().length}
        fallback={
          <EmptyState
            title="No messages"
            description="Errors, refused play() calls and waits for data show up here."
          />
        }
      >
        <ol class="media-log">
          <For each={shown()}>
            {(message) => (
              <li class={`media-entry media-${message.level}`}>
                <span class="media-time">{stamp(message.time)}</span>
                <span>
                  <Show when={message.level !== 'info'}>
                    <b>{message.level === 'error' ? 'Error: ' : 'Warning: '}</b>
                  </Show>
                  {message.text}
                </span>
              </li>
            )}
          </For>
        </ol>
      </Show>
    )
  }

  const Details = (own: { item: MediaRecord; el: HTMLMediaElement }) => (
    <div class="media-detail">
      <Controls item={own.item} el={own.el} />
      <Show when={status()}>
        <p class="media-status" role="status">
          {status()}
        </p>
      </Show>
      <Tabs tabs={TABS} active={tab()} onChange={(id) => setTab(id as Tab)} />
      <Show when={tab() !== 'properties'}>
        <Toolbar>
          <Show when={tab() === 'events'} fallback={<span class="toolbar-spacer" />}>
            <FilterInput value={filter()} onInput={setFilter} placeholder="Filter events" />
            <ToolbarCheckbox checked={frequent()} onChange={setFrequent}>
              timeupdate, progress
            </ToolbarCheckbox>
          </Show>
          <ToolbarButton
            label={`Clear ${tab()}`}
            onClick={() => recorder.clear(own.item, tab() as 'events' | 'messages')}
          >
            <TrashIcon />
          </ToolbarButton>
        </Toolbar>
      </Show>
      <div
        class="media-body"
        tabindex="0"
        role="region"
        aria-label={TABS.find(({ id }) => id === tab())!.label}
      >
        <Switch>
          <Match when={tab() === 'properties'}>
            <Properties el={own.el} />
          </Match>
          <Match when={tab() === 'events'}>
            <Events item={own.item} />
          </Match>
          <Match when={tab() === 'messages'}>
            <Messages item={own.item} />
          </Match>
        </Switch>
      </div>
    </div>
  )

  return (
    <div class="media">
      <Show
        when={records().length}
        fallback={
          <EmptyState
            title="No players"
            description="The page has no audio or video element. One that is not in the page shows up once it plays."
          />
        }
      >
        <SplitView
          initial={0.7}
          first={
            <ul class="media-list" aria-label="Players">
              <For each={records()}>
                {(item) => (
                  <Show when={item.element()} keyed>
                    {(el) => <Row item={item} el={el} />}
                  </Show>
                )}
              </For>
            </ul>
          }
          second={
            <Show when={record()} keyed>
              {(item) => (
                <Show when={item.element()} keyed>
                  {(el) => <Details item={item} el={el} />}
                </Show>
              )}
            </Show>
          }
        />
      </Show>
    </div>
  )
}
