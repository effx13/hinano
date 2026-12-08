import type { PluginContext } from '@hinano/plugin-kit'
import { formatBytes, formatDuration } from '@hinano/plugin-kit'
import { ClearIcon } from '@hinano/ui/icons'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import type { Collector } from './collector'
import { createSampler } from './sampler'
import { pushSample, sparkline } from './sparkline'
import type { VitalName } from './vitals'
import { rate } from './vitals'

const HISTORY = 60
const WIDTH = 240
const HEIGHT = 40

type MetricId = 'fps' | 'heap' | 'nodes' | 'blocking'

interface Metric {
  id: MetricId
  label: string
  floor: number
  format: (value: number) => string
}

interface Memory {
  usedJSHeapSize: number
  totalJSHeapSize: number
}

const round = (value: number) => String(Math.round(value))

const VITALS: ReadonlyArray<readonly [VitalName, string]> = [
  ['LCP', 'Largest Contentful Paint'],
  ['INP', 'Interaction to Next Paint'],
  ['CLS', 'Cumulative Layout Shift'],
  ['FCP', 'First Contentful Paint'],
  ['TTFB', 'Time to First Byte'],
]

const RATINGS = { good: 'Good', 'needs-improvement': 'Needs improvement', poor: 'Poor' }

function Chart(props: { metric: Metric; values: readonly number[]; label: string }) {
  const max = () => Math.max(props.metric.floor, ...props.values)
  return (
    <figure class={`perf-chart perf-${props.metric.id}`}>
      <figcaption class="perf-chart-caption">
        <span>{props.metric.label}</span>
        <span class="perf-muted">max {props.metric.format(max())}</span>
      </figcaption>
      <svg
        class="perf-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${props.metric.label} over the last minute, now ${props.label}`}
      >
        <path class="perf-area" d={sparkline(props.values, HISTORY, WIDTH, HEIGHT, max(), true)} />
        <path class="perf-line" d={sparkline(props.values, HISTORY, WIDTH, HEIGHT, max())} />
      </svg>
    </figure>
  )
}

const memory = () => (performance as { memory?: Memory }).memory

export function PerformancePanel(props: { context: PluginContext; collector: Collector }) {
  const { context, collector } = props
  const metrics: Metric[] = [{ id: 'fps', label: 'Frames per second', floor: 60, format: round }]
  if (memory()) metrics.push({ id: 'heap', label: 'JS heap used', floor: 1, format: formatBytes })
  metrics.push({ id: 'nodes', label: 'DOM nodes', floor: 1, format: round })
  if (collector.longTasks) {
    metrics.push({ id: 'blocking', label: 'Blocking time / s', floor: 50, format: formatDuration })
  }

  const history: Record<MetricId, number[]> = { fps: [], heap: [], nodes: [], blocking: [] }
  const [version, setVersion] = createSignal(0)
  const [vitals, setVitals] = createSignal(0)
  const [hidden, setHidden] = createSignal(context.storage.get<MetricId[]>('hidden', []))
  const [running, setRunning] = createSignal(false)
  let blocked = 0

  const sampler = createSampler((fps) => {
    const heap = memory()
    const blocking = collector.longTasks?.blocking ?? 0
    pushSample(history.fps, Math.round(fps), HISTORY)
    if (heap) pushSample(history.heap, heap.usedJSHeapSize, HISTORY)
    pushSample(history.nodes, document.getElementsByTagName('*').length, HISTORY)
    pushSample(history.blocking, blocking - blocked, HISTORY)
    blocked = blocking
    setVersion(version() + 1)
  })
  const update = () => {
    const active = context.ui.isActive() && document.visibilityState === 'visible'
    if (active && !running()) {
      blocked = collector.longTasks?.blocking ?? 0
      sampler.start()
    } else if (!active) sampler.stop()
    setRunning(active)
  }
  update()
  document.addEventListener('visibilitychange', update)
  onCleanup(context.ui.onVisibilityChange(update))
  onCleanup(collector.subscribe(() => setVitals(vitals() + 1)))
  onCleanup(() => {
    document.removeEventListener('visibilitychange', update)
    sampler.stop()
  })

  const latest = (id: MetricId) => (version(), history[id][history[id].length - 1])
  const valueOf = (metric: Metric) => {
    const value = latest(metric.id)
    if (value === undefined) return '–'
    const heap = metric.id === 'heap' && memory()
    return heap
      ? `${formatBytes(value)} of ${formatBytes(heap.totalJSHeapSize)}`
      : metric.format(value)
  }
  const toggle = (id: MetricId, shown: boolean) => {
    const next = hidden().filter((item) => item !== id)
    if (!shown) next.push(id)
    setHidden(next)
    context.storage.set('hidden', next)
  }
  const clear = () => {
    for (const values of Object.values(history)) values.length = 0
    setVersion(version() + 1)
  }

  return (
    <div class="perf">
      <Toolbar>
        <ToolbarButton label="Clear history" onClick={clear}>
          <ClearIcon />
        </ToolbarButton>
        <span class="perf-status" role="status">
          {running() ? 'Sampling every second' : 'Paused while hidden'}
        </span>
      </Toolbar>
      <div class="perf-body" tabindex="0" role="region" aria-label="Performance">
        <section class="perf-section">
          <h2 class="perf-title">Performance monitor</h2>
          <ul class="perf-metrics">
            <For each={metrics}>
              {(metric) => (
                <li>
                  <label class={`perf-toggle perf-${metric.id}`}>
                    <input
                      type="checkbox"
                      checked={!hidden().includes(metric.id)}
                      onChange={(event) => toggle(metric.id, event.currentTarget.checked)}
                    />
                    <span class="perf-swatch" aria-hidden="true" />
                    <span class="perf-name">{metric.label}</span>
                    <span class="perf-value">{valueOf(metric)}</span>
                  </label>
                </li>
              )}
            </For>
          </ul>
          <Show when={collector.longTasks}>
            <p class="perf-note">
              {(vitals(), collector.longTasks!.count)} long tasks,{' '}
              {formatDuration((vitals(), collector.longTasks!.blocking))} total blocking time since
              page load
            </p>
          </Show>
          <div class="perf-charts">
            <For each={metrics}>
              {(metric) => (
                <Show when={!hidden().includes(metric.id)}>
                  <Chart
                    metric={metric}
                    values={(version(), history[metric.id])}
                    label={valueOf(metric)}
                  />
                </Show>
              )}
            </For>
          </div>
        </section>
        <section class="perf-section">
          <h2 class="perf-title">Web Vitals</h2>
          <ul class="perf-vitals">
            <For each={VITALS}>
              {([name, title]) => {
                const value = () => (vitals(), collector.vitals[name])
                const rating = () => {
                  const current = value()
                  return current === undefined ? undefined : rate(name, current)
                }
                return (
                  <li class="perf-vital" data-rating={rating()}>
                    <span class="perf-vital-name">{name}</span>
                    <Show
                      when={collector.supports(name)}
                      fallback={<span class="perf-muted">Not supported in this browser</span>}
                    >
                      <Show
                        when={rating()}
                        fallback={
                          <span class="perf-muted">
                            {name === 'INP' ? 'Waiting for an interaction' : 'Waiting for data'}
                          </span>
                        }
                      >
                        {(current) => (
                          <>
                            <span class="perf-vital-value">
                              {name === 'CLS' ? value()!.toFixed(3) : formatDuration(value()!)}
                            </span>
                            <span class="perf-vital-rating">{RATINGS[current()]}</span>
                          </>
                        )}
                      </Show>
                    </Show>
                    <span class="perf-vital-title">{title}</span>
                  </li>
                )
              }}
            </For>
          </ul>
        </section>
      </div>
    </div>
  )
}
