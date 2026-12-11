import type { PluginContext } from '@hinano/plugin-kit'
import { CloseIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { ToolbarButton, ToolbarCheckbox } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Index, onCleanup, Show } from 'solid-js'
import {
  explain,
  formatLatency,
  formatNumber,
  isIos,
  nameOf,
  propertiesOf,
  summarize,
} from './describe'
import { Meter } from './meter'
import { paramsOf } from './tracker'
import type { AudioTracker, ContextInfo, Graph, NodeInfo } from './tracker'
import { buildRows } from './tree'

const POLL_MS = 250
const STUCK_MS = 1500
const MAX_ROWS = 300
const MAX_DEPTH = 12

type Pair = readonly [string, string]

const titleOf = (info: ContextInfo) =>
  `${info.offline ? 'OfflineAudioContext' : 'AudioContext'} ${info.id}`

const stateOf = (info: ContextInfo): string => info.context?.state ?? 'closed'

function Rows(props: { items: readonly Pair[] }) {
  return (
    <dl class="kv">
      <Index each={props.items}>
        {(item) => (
          <>
            <dt>{item()[0]}</dt>
            <dd>{item()[1]}</dd>
          </>
        )}
      </Index>
    </dl>
  )
}

/** Members only some browsers have. */
interface Newer {
  renderQuantumSize?: number
  playbackStats?: { underrunEvents: number; underrunDuration: number }
}

function factsOf(info: ContextInfo, graph: Graph): Pair[] {
  const context = info.context as (AudioContext & OfflineAudioContext & Newer) | undefined
  if (!context) return []
  const { destination, sampleRate, playbackStats: stats } = context
  const time = context.currentTime.toFixed(2)
  const rows: Pair[] = [
    [
      'Current time',
      info.offline ? `${time} / ${(context.length / sampleRate).toFixed(2)} s` : `${time} s`,
    ],
    ['Sample rate', `${sampleRate} Hz`],
    ['Render quantum size', `${context.renderQuantumSize ?? 128} frames`],
    ['Output channels', `${destination.channelCount} (max ${destination.maxChannelCount})`],
    ['Nodes', `${graph.nodes.length}${graph.dropped ? ` + ${graph.dropped}` : ''}`],
  ]
  if (!info.offline) {
    rows.push(
      ['Base latency', formatLatency(context.baseLatency)],
      ['Output latency', formatLatency(context.outputLatency)],
    )
    if (stats) {
      const { underrunEvents, underrunDuration } = stats
      rows.push(['Underruns', `${underrunEvents} (${formatLatency(underrunDuration)})`])
    }
  }
  return rows
}

const port = (index: number) => (index ? ` [${index}]` : '')

function linksOf(id: number, graph: Graph): Pair[] {
  const names = new Map(graph.nodes.map((item) => [item.id, nameOf(item)]))
  const rows: Pair[] = []
  for (const link of graph.links) {
    if (link.to !== id) continue
    const label = link.param ? `${link.param} from` : 'Input from'
    rows.push([label, `${names.get(link.from) ?? ''}${port(link.output)}`])
  }
  for (const link of graph.links) {
    if (link.from !== id) continue
    const target = link.param ? `.${link.param}` : port(link.input)
    rows.push(['Output to', `${names.get(link.to) ?? ''}${target}`])
  }
  return rows
}

function NodeDetail(props: { info: NodeInfo; graph: Graph; onClose: () => void }) {
  const links = createMemo(() => linksOf(props.info.id, props.graph))
  const params = () => (props.info.node ? paramsOf(props.info.node) : [])

  return (
    <div class="wa-detail" role="region" aria-label="Node details" tabindex="0">
      <div class="wa-detail-head">
        <h2>{nameOf(props.info)}</h2>
        <ToolbarButton label="Close details" onClick={() => props.onClose()}>
          <CloseIcon />
        </ToolbarButton>
      </div>
      <Show when={params().length}>
        <h3>Parameters</h3>
        <ul>
          <Index each={params()}>
            {(item) => (
              <li class="wa-param">
                <span class="p-name">{item()[0]}</span>
                <span>{formatNumber((props.graph, item()[1].value))}</span>
                <span class="muted">{rangeOf(item()[1])}</span>
              </li>
            )}
          </Index>
        </ul>
      </Show>
      <h3>Connections</h3>
      <Show when={links().length} fallback={<span class="muted">None</span>}>
        <Rows items={links()} />
      </Show>
      <h3>Properties</h3>
      <Rows items={propertiesOf(props.info)} />
    </div>
  )
}

const nodeSummary = ({ node }: NodeInfo) => (node ? summarize(node) : '')

const rangeOf = ({ minValue, maxValue }: AudioParam) =>
  maxValue > 3e38 && minValue < -3e38 ? '' : `${formatNumber(minValue)} … ${formatNumber(maxValue)}`

function GraphView(props: {
  graph: Graph
  selected: number | undefined
  onSelect: (id: number) => void
}) {
  const nodes = createMemo(() => new Map(props.graph.nodes.map((item) => [item.id, item])))
  const all = createMemo(() => buildRows(props.graph))
  const firstLoose = createMemo(() => all().findIndex((row) => row.loose))

  return (
    <div class="wa-graph">
      <h2>Graph</h2>
      <p class="muted">Inputs are indented under the node they feed.</p>
      <ul aria-label="Audio graph">
        <Index each={all().slice(0, MAX_ROWS)}>
          {(row, index) => {
            const info = () => nodes().get(row().id)!
            const side = () => {
              const { repeat } = row()
              if (repeat === 'loop') return '↻ feedback'
              return repeat ? '↑ listed above' : nodeSummary(info())
            }
            return (
              <li>
                <Show when={index === firstLoose()}>
                  <h3 class="wa-loose">Not connected to the destination</h3>
                </Show>
                <button
                  type="button"
                  class="wa-node"
                  aria-pressed={row().id === props.selected}
                  onClick={() => props.onSelect(row().id)}
                  style={{ 'padding-left': `${8 + Math.min(row().depth, MAX_DEPTH) * 14}px` }}
                >
                  <Show when={row().param}>
                    <span class="wa-mod">{row().param} ←</span>
                  </Show>
                  <span class="wa-name">{nameOf(info())}</span>
                  <span class="wa-sum">{side()}</span>
                  <Show when={info().source === 'not started' && !row().repeat}>
                    <span class="wa-state wa-suspended">not started</span>
                  </Show>
                </button>
              </li>
            )
          }}
        </Index>
      </ul>
      <Show when={all().length > MAX_ROWS}>
        <p class="muted">{`${all().length - MAX_ROWS} more rows not shown.`}</p>
      </Show>
    </div>
  )
}

/** The WebAudio panel UI. It only reads; the {@link AudioTracker} does the patching. */
export function WebAudioPanel(props: { context: PluginContext; tracker: AudioTracker }) {
  const { tracker } = props
  const { ui } = props.context
  const ios = isIos(navigator)
  const [visible, setVisible] = createSignal(ui.isActive())
  const [tick, setTick] = createSignal(0)
  const [chosen, setChosen] = createSignal<number>()
  const [selected, setSelected] = createSignal<number>()
  const [meter, setMeter] = createSignal(false)
  const [error, setError] = createSignal('')
  const clocks = new Map<number, { time: number; at: number }>()

  const refresh = () => setTick((value) => value + 1)
  let timer: ReturnType<typeof setInterval> | undefined
  const poll = (active: boolean) => {
    clearInterval(timer)
    clocks.clear()
    timer = active ? setInterval(refresh, POLL_MS) : undefined
    setVisible(active)
    if (active) refresh()
  }
  poll(ui.isActive())
  onCleanup(ui.onVisibilityChange(poll))
  onCleanup(() => clearInterval(timer))

  const contexts = createMemo(() => (tick(), tracker.contexts()))
  const ids = createMemo(() => contexts().map((item) => item.id))
  const byId = (id: number | undefined) => contexts().find((item) => item.id === id)
  const current = createMemo(() => byId(chosen()) ?? contexts()[0])
  const currentId = createMemo(() => current()?.id)
  const graph = createMemo<Graph>(() => {
    const info = current()
    return info ? tracker.graph(info.id) : { nodes: [], links: [], dropped: 0 }
  })
  const node = () => graph().nodes.find((item) => item.id === selected())

  const stuck = ({ id, context }: ContextInfo) => {
    const clock = clocks.get(id)
    if (!context) return false
    if (context.state !== 'running' || clock?.time !== context.currentTime) {
      clocks.set(id, { time: context.currentTime, at: Date.now() })
      return false
    }
    return Date.now() - clock.at > STUCK_MS
  }

  const note = createMemo(() => {
    const info = current()
    return info && explain({ ...info, state: stateOf(info), ios, stuck: stuck(info) })
  })
  const silent = () => /suspended|interrupted/.test(current() ? stateOf(current()!) : '')

  const pick = (id: number) => {
    if (id !== currentId()) setSelected(undefined)
    setChosen(id)
    setError('')
  }

  const toggle = (id: number, running: boolean) => {
    pick(id)
    const done = running ? tracker.suspend(id) : tracker.resume(id)
    done
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : `${reason}`))
      .finally(refresh)
  }

  const list = () => (
    <ul aria-label="Audio contexts">
      <For each={ids()}>
        {(id) => {
          const info = createMemo<ContextInfo>((last) => byId(id) ?? last, byId(id)!)
          const state = () => stateOf(info())
          const action = () => (state() === 'running' ? 'Suspend' : 'Resume')
          return (
            <li class="wa-context" classList={{ 'wa-current': id === currentId() }}>
              <button
                type="button"
                class="wa-pick"
                aria-pressed={id === currentId()}
                onClick={() => pick(id)}
              >
                <span class="wa-name">{titleOf(info())}</span>
                <span class={`wa-state wa-${state()}`}>{state()}</span>
              </button>
              <Show when={!info().offline && state() !== 'closed'}>
                <button
                  type="button"
                  class="button"
                  aria-label={`${action()} ${titleOf(info())}`}
                  onClick={() => toggle(id, state() === 'running')}
                >
                  {action()}
                </button>
              </Show>
            </li>
          )
        }}
      </For>
    </ul>
  )

  return (
    <Show
      when={tracker.supported}
      fallback={
        <EmptyState
          title="Web Audio cannot be inspected here"
          description="This needs the Web Audio API and WeakRef: iOS 14.5, Chrome 84, Firefox 79 or newer."
        />
      }
    >
      <Show
        when={contexts().length}
        fallback={
          <EmptyState
            title="No audio contexts"
            description="A context made before this panel loaded appears when it next creates or connects a node, or is resumed. Turn on Load automatically in Settings › Integrations to catch it from the start."
          />
        }
      >
        <SplitView
          initial={0.45}
          first={
            <div class="wa-main" role="region" aria-label="WebAudio" tabindex="0">
              {list()}
              <div role="status">
                <Show when={error()}>
                  <p class="wa-note wa-error">{error()}</p>
                </Show>
                <Show when={note()}>
                  <p class="wa-note" classList={{ 'wa-warn': silent() }}>
                    {note()}
                  </p>
                </Show>
              </div>
              <Show when={current()}>
                {(info) => (
                  <>
                    <Show when={info().late}>
                      <p class="wa-note">
                        Found after it was created: nodes and connections made before that are
                        missing.
                      </p>
                    </Show>
                    <div class="wa-facts">
                      <Rows items={factsOf(info(), graph())} />
                    </div>
                    <Show when={!info().offline && stateOf(info()) !== 'closed'}>
                      <div class="wa-output">
                        <ToolbarCheckbox checked={meter()} onChange={setMeter}>
                          Output level
                        </ToolbarCheckbox>
                        <Show when={meter() && visible() && currentId()} keyed>
                          {(id) => <Meter tracker={tracker} id={id} />}
                        </Show>
                      </div>
                    </Show>
                    <GraphView graph={graph()} selected={selected()} onSelect={setSelected} />
                  </>
                )}
              </Show>
            </div>
          }
          second={
            node() && (
              <NodeDetail info={node()!} graph={graph()} onClose={() => setSelected(undefined)} />
            )
          }
        />
      </Show>
    </Show>
  )
}
