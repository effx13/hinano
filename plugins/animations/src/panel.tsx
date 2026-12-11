import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { PauseIcon, PlayIcon, RefreshIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState, KeyValueList } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton, ToolbarDivider, ToolbarSelect } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { batch, createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { replayAnimations, seekAnimation, setTiming, START_EVENTS } from './control'
import type { AnimationControl } from './control'
import type { AnimationGroup, AnimationInfo } from './model'
import {
  describe,
  dropRepeats,
  formatMs,
  formatTime,
  groupByStart,
  groupEnd,
  keyframesOf,
  merge,
  selectorOf,
  spanOf,
  timelineOf,
} from './model'

const POLL_MS = 200
const GROUP = 'hinano-animations'
const REVEAL = 'elements.revealObject'

const KINDS: Record<AnimationInfo['kind'], string> = {
  'css-animation': 'CSS animation',
  'css-transition': 'CSS transition',
  web: 'Web animation',
}

const RATES = [
  { value: '1', label: '100%' },
  { value: '0.25', label: '25%' },
  { value: '0.1', label: '10%' },
] as const

type Rate = (typeof RATES)[number]['value']

const sameList = (a: readonly Animation[], b: readonly Animation[]) =>
  a.length === b.length && a.every((item, index) => item === b[index])

const times = (value: number) => (Number.isFinite(value) ? String(value) : '∞')

const nameOf = (info: AnimationInfo) => info.name || '(anonymous)'

const targetOf = (info: AnimationInfo) => (info.target ? selectorOf(info.target, info.pseudo) : '')

const TIMELINES: Record<AnimationInfo['timeline'], string> = {
  document: 'Document',
  scroll: 'Scroll',
  view: 'View',
}

const SCROLL_NOTE =
  'Driven by scrolling: scroll the page to move it. It cannot be scrubbed or replayed.'

const replayable = (items: readonly Animation[]) =>
  items.some((item) => timelineOf(item) === 'document')

const fixed = (info: AnimationInfo) => info.timeline !== 'document'

const time = (info: AnimationInfo, value: number) => formatTime(value, info.unit)

const percent = (value: number) => `${Number((value * 100).toFixed(2))}%`

function Timing(props: { animation: Animation; info: AnimationInfo; key: 'duration' | 'delay' }) {
  const value = createMemo(() => Number(props.info[props.key].toFixed(2)))
  return (
    <span class="anim-timing">
      <input
        type="number"
        inputmode="decimal"
        step="any"
        min={props.key === 'duration' ? 0 : undefined}
        aria-label={`${props.key === 'duration' ? 'Duration' : 'Delay'} in milliseconds`}
        value={value()}
        onChange={(event) => {
          const input = event.currentTarget
          const next = input.valueAsNumber
          if (!setTiming(props.animation, { [props.key]: next })) input.value = String(value())
        }}
      />
      ms
    </span>
  )
}

function Keyframes(props: { animation: Animation }) {
  const frames = createMemo(() => keyframesOf(props.animation))
  return (
    <Show when={frames().length}>
      <h3 class="anim-subtitle">Keyframes</h3>
      <ol class="anim-frames">
        <For each={frames()}>
          {(frame, index) => (
            <li>
              <div class="anim-frame-head">
                <span>{percent(frame.offset)}</span>
                <Show when={index() < frames().length - 1}>
                  <span class="muted">{frame.easing}</span>
                </Show>
              </div>
              <For each={frame.properties}>
                {([name, value]) => (
                  <div class="anim-decl">
                    <span class="anim-prop">{name}</span>: {value}
                  </div>
                )}
              </For>
            </li>
          )}
        </For>
      </ol>
    </Show>
  )
}

function Details(props: { animation: Animation; info: AnimationInfo }) {
  const info = () => props.info
  const playing = () => info().playState === 'running'
  const note = () => (fixed(info()) ? 'anim-scroll-note' : undefined)

  const toggle = () => {
    try {
      if (playing()) props.animation.pause()
      else props.animation.play()
    } catch {}
  }

  const rows: Array<[string, JSX.Element]> = [
    ['Type', <>{KINDS[info().kind]}</>],
    ['Target', <>{targetOf(info()) || '–'}</>],
    ['Timeline', <>{TIMELINES[info().timeline]}</>],
    [
      'Duration',
      <Show when={!fixed(info())} fallback={time(info(), info().duration)}>
        <Timing animation={props.animation} info={info()} key="duration" />
      </Show>,
    ],
    [
      'Delay',
      <Show when={!fixed(info())} fallback={time(info(), info().delay)}>
        <Timing animation={props.animation} info={info()} key="delay" />
      </Show>,
    ],
    ['End delay', <>{time(info(), info().endDelay)}</>],
    ['Iterations', <>{times(info().iterations)}</>],
    ['Direction', <>{info().direction}</>],
    ['Fill', <>{info().fill}</>],
    ['Easing', <>{info().easing}</>],
    ['Play state', <>{info().playState}</>],
    ['Playback rate', <>{info().playbackRate}</>],
  ]

  return (
    <div class="anim-detail">
      <h2 class="anim-title">{nameOf(info())}</h2>
      <div class="anim-actions">
        <button type="button" class="button" onClick={toggle}>
          {playing() ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          class="button"
          disabled={fixed(info())}
          aria-describedby={note()}
          onClick={() => replayAnimations([props.animation])}
        >
          Replay
        </button>
      </div>
      <Show when={fixed(info())}>
        <p id="anim-scroll-note" class="anim-note">
          {SCROLL_NOTE}
        </p>
      </Show>
      <label class="anim-scrub">
        <span>Current time {time(info(), info().time)}</span>
        <input
          type="range"
          min="0"
          max={Math.max(1, Math.round(info().end))}
          step="1"
          value={Math.round(info().time)}
          disabled={fixed(info())}
          aria-describedby={note()}
          aria-valuetext={time(info(), info().time)}
          onInput={(event) => seekAnimation(props.animation, event.currentTarget.valueAsNumber)}
        />
      </label>
      <KeyValueList items={rows} />
      <Keyframes animation={props.animation} />
    </div>
  )
}

/** The Animations panel UI. It owns nothing global; the {@link AnimationControl} does. */
export function AnimationsPanel(props: {
  context: PluginContext
  control: AnimationControl
  objects: ObjectAccess
}) {
  const { context, control, objects } = props
  const { session } = context
  const doc = document
  const firstSeen = new WeakMap<Animation, number>()
  const [known, setKnown] = createSignal<readonly Animation[]>([])
  const [live, setLive] = createSignal<readonly Animation[]>([], { equals: sameList })
  const [tick, setTick] = createSignal(0)
  const [selected, setSelected] = createSignal<Animation>()
  const [rate, setRate] = createSignal(String(control.rate()) as Rate)
  const [paused, setPaused] = createSignal(control.paused())
  const [status, setStatus] = createSignal('')
  const supported = typeof doc.getAnimations === 'function'

  const refresh = () => {
    const current = control.list()
    const now = doc.timeline?.currentTime
    current.forEach((animation) => {
      if (firstSeen.has(animation)) return
      const start = animation.startTime
      firstSeen.set(
        animation,
        typeof start === 'number' ? start : typeof now === 'number' ? now : performance.now(),
      )
    })
    batch(() => {
      setKnown((list) => merge(list, current))
      setLive(current)
      setTick((value) => value + 1)
    })
    forgetRepeats()
  }

  const targetIds = new WeakMap<Element, number>()
  let targetId = 0
  const keyOf = (animation: Animation) => {
    const { kind, name, pseudo, target } = describe(animation)
    if (target && !targetIds.has(target)) targetIds.set(target, ++targetId)
    const properties =
      kind === 'web' &&
      keyframesOf(animation).flatMap((frame) => frame.properties.map(([key]) => key))
    return [kind, target && targetIds.get(target), pseudo, name, properties].join('|')
  }

  const groups = createMemo<AnimationGroup<Animation>[]>((previous) =>
    dropRepeats(
      groupByStart(known(), (animation) => firstSeen.get(animation) ?? 0, 50, previous),
      keyOf,
      (animation) => live().includes(animation),
    ),
  )

  const forgetRepeats = () => {
    const shown = groups().flatMap((group) => group.items)
    if (shown.length === known().length) return
    const current = selected()
    setKnown((list) => list.filter((animation) => shown.includes(animation)))
    if (!current || shown.includes(current)) return
    const key = keyOf(current)
    select(shown.find((animation) => keyOf(animation) === key))
  }
  const infoOf = (animation: Animation) => (tick(), describe(animation))

  let overlay: Promise<unknown> | undefined
  const nodeIdOf = async (element: Element) => {
    const objectId = objects.register(element, GROUP)
    if (!objectId) return undefined
    try {
      return (await session.send('DOM.requestNode', { objectId })).nodeId
    } finally {
      objects.release(objectId)
    }
  }

  let highlightToken = 0
  const highlight = async (element: Element | undefined) => {
    const token = ++highlightToken
    try {
      if (!element?.isConnected) throw new Error()
      await (overlay ??= Promise.all([
        session.send('DOM.enable', {}),
        session.send('Overlay.enable', {}),
      ]))
      const nodeId = await nodeIdOf(element)
      if (nodeId === undefined) return
      if (token === highlightToken) await session.send('Overlay.highlightNode', { nodeId })
    } catch {
      await session.send('Overlay.hideHighlight', {}).catch(() => {})
    }
  }
  onCleanup(() => {
    highlightToken++
    session.send('Overlay.hideHighlight', {}).catch(() => {})
    objects.releaseGroup(GROUP)
  })

  const reveal = async (element: Element) => {
    // The command is declared by the Elements plugin, which this package does not depend on.
    const registry = context.commands as unknown as {
      has(id: string): boolean
      execute(id: string, objectId: string): Promise<void>
    }
    try {
      if (!element.isConnected) throw new Error('The element is no longer in the page')
      if (!registry.has(REVEAL)) throw new Error('The Elements panel is not loaded')
      const objectId = objects.register(element, GROUP)
      if (!objectId) return
      try {
        await registry.execute(REVEAL, objectId)
      } finally {
        objects.release(objectId)
      }
    } catch (reason) {
      setStatus((reason as Error).message || 'Could not reveal the element')
    }
  }

  const select = (animation: Animation | undefined) => {
    setSelected(animation)
    setStatus('')
    void highlight(animation && describe(animation).target)
  }

  // Transitions shorter than the polling interval would be missed without these.
  let frame = 0
  const onStart = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      refresh()
    })
  }
  const listen = (active: boolean) => {
    START_EVENTS.forEach((type) =>
      active
        ? doc.addEventListener(type, onStart, true)
        : doc.removeEventListener(type, onStart, true),
    )
    if (active) return
    cancelAnimationFrame(frame)
    frame = 0
  }

  let timer: ReturnType<typeof setInterval> | undefined
  const poll = (active: boolean) => {
    clearInterval(timer)
    listen(active && supported)
    timer = active && supported ? setInterval(refresh, POLL_MS) : undefined
    if (active && supported) refresh()
    const current = selected()
    if (current) void highlight(active ? describe(current).target : undefined)
  }
  poll(true)
  onCleanup(context.ui.onVisibilityChange(poll))
  onCleanup(() => {
    clearInterval(timer)
    listen(false)
  })

  const togglePause = () => {
    if (paused()) control.resumeAll()
    else control.pauseAll()
    setPaused(control.paused())
    refresh()
  }

  const changeRate = (value: Rate) => {
    control.setRate(Number(value))
    setRate(value)
    refresh()
  }

  const clear = () => {
    const current = new Set(live())
    setKnown((list) => list.filter((animation) => current.has(animation)))
    if (selected() && !current.has(selected()!)) select(undefined)
  }

  const count = () => live().length

  const Row = (rowProps: { animation: Animation; total: number }) => {
    const info = createMemo(() => infoOf(rowProps.animation))
    const span = () => spanOf(info(), rowProps.total)
    const isSelected = () => selected() === rowProps.animation
    return (
      <li class="anim-row" classList={{ 'anim-gone': !live().includes(rowProps.animation) }}>
        <button
          type="button"
          class="anim-main"
          aria-pressed={isSelected()}
          onClick={() => select(isSelected() ? undefined : rowProps.animation)}
        >
          <span class="anim-line">
            <span class={`anim-kind anim-${info().kind}`}>{KINDS[info().kind]}</span>
            <span class="anim-name">{nameOf(info())}</span>
          </span>
          <span class="anim-meta">
            {time(info(), info().duration)}
            {info().delay ? ` · delay ${time(info(), info().delay)}` : ''}
            {fixed(info()) ? ` · ${TIMELINES[info().timeline].toLowerCase()} timeline` : ''}
            {info().iterations !== 1 ? ` · ×${times(info().iterations)}` : ''}
            {` · ${info().easing} · ${info().playState}`}
          </span>
          <span class="anim-bar" aria-hidden="true">
            <span style={{ left: percent(span().left), width: percent(span().width) }}>
              <span style={{ transform: `scaleX(${span().progress})` }} />
            </span>
          </span>
        </button>
        <Show when={info().target}>
          {(target) => (
            <button
              type="button"
              class="anim-target"
              aria-label={`Reveal ${targetOf(info())} in Elements`}
              title="Reveal in Elements"
              onClick={() => void reveal(target())}
            >
              {targetOf(info())}
            </button>
          )}
        </Show>
      </li>
    )
  }

  const Group = (groupProps: { group: AnimationGroup<Animation> }) => {
    const items = () => groupProps.group.items
    const timed = () => items().filter((item) => timelineOf(item) === 'document')
    const infos = createMemo(() => timed().map(infoOf))
    const total = () => groupEnd(infos())
    // Infinite animations report the time in the current iteration, which the scale counts several of.
    const at = () => {
      infos()
      const times = timed().map((item) => Number(item.currentTime ?? 0))
      return Math.min(total(), Math.max(0, ...times))
    }
    const playing = () => infos().some((info) => info.playState === 'running')
    const pausedItems = () => timed().filter((item) => item.playState === 'paused')

    const toggle = () => {
      const wasPlaying = playing()
      for (const item of timed()) {
        try {
          if (wasPlaying && item.playState === 'running') item.pause()
          else if (!wasPlaying && item.playState === 'paused') item.play()
        } catch {}
      }
      refresh()
    }

    return (
      <section class="anim-group">
        <div class="anim-group-head">
          <h2>
            {items().length === 1 ? '1 animation' : `${items().length} animations`}
            <span class="muted"> at {formatMs(groupProps.group.start)}</span>
          </h2>
          <Show when={timed().length}>
            <input
              class="anim-group-scrub"
              type="range"
              min="0"
              max={Math.max(1, Math.round(total()))}
              step="1"
              value={Math.round(at())}
              aria-label="Current time of the group"
              aria-valuetext={formatMs(at())}
              onInput={(event) => {
                const value = event.currentTarget.valueAsNumber
                timed().forEach((item) => seekAnimation(item, value))
              }}
            />
          </Show>
          <ToolbarButton
            label={
              replayable(items())
                ? 'Replay group'
                : 'Replay group (scroll-driven animations cannot be replayed)'
            }
            disabled={!replayable(items())}
            onClick={() => replayAnimations(items())}
          >
            <RefreshIcon />
          </ToolbarButton>
          <Show when={timed().length}>
            <ToolbarButton
              label={playing() ? 'Pause group' : 'Play group'}
              disabled={(tick(), !playing() && !pausedItems().length)}
              onClick={toggle}
            >
              <Show when={playing()} fallback={<PlayIcon />}>
                <PauseIcon />
              </Show>
            </ToolbarButton>
          </Show>
        </div>
        <ul class="anim-rows">
          <For each={items()}>{(animation) => <Row animation={animation} total={total()} />}</For>
        </ul>
      </section>
    )
  }

  return (
    <div class="anim">
      <Toolbar>
        <ToolbarButton
          label={paused() ? 'Resume all' : 'Pause all'}
          active={paused()}
          onClick={togglePause}
        >
          <Show when={paused()} fallback={<PauseIcon />}>
            <PlayIcon />
          </Show>
        </ToolbarButton>
        <ToolbarSelect label="Playback rate" value={rate()} options={RATES} onChange={changeRate} />
        <ToolbarDivider />
        <ToolbarButton label="Clear finished animations" onClick={clear}>
          <TrashIcon />
        </ToolbarButton>
        <span class="anim-count muted" role="status">
          {status() || `${count()} active`}
        </span>
      </Toolbar>
      <Show
        when={supported}
        fallback={
          <EmptyState
            title="Not supported"
            description="This browser does not have document.getAnimations()."
          />
        }
      >
        <SplitView
          first={
            <div class="anim-list" tabindex="0" role="region" aria-label="Animations">
              <Show
                when={groups().length}
                fallback={
                  <EmptyState
                    title="No animations"
                    description="CSS animations, transitions and Web Animations show up here while they run."
                  />
                }
              >
                <For each={groups()}>{(group) => <Group group={group} />}</For>
              </Show>
            </div>
          }
          second={
            selected() && (
              <div class="anim-detail-pane" tabindex="0" role="region" aria-label="Animation">
                <Details animation={selected()!} info={infoOf(selected()!)} />
              </div>
            )
          }
        />
      </Show>
    </div>
  )
}
