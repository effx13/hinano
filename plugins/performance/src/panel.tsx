import type { PluginContext } from '@hinano/plugin-kit'
import { formatBytes, formatDuration } from '@hinano/plugin-kit'
import { ClearIcon } from '@hinano/ui/icons'
import { KeyValueList, Section } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createMemo, createSignal, For, onCleanup } from 'solid-js'
import type { Collector, LogItem, LogName } from './collector'
import { createSampler } from './sampler'
import type { Rating, VitalName } from './vitals'
import { rate, THRESHOLDS } from './vitals'

const HISTORY = 60

interface Metric {
  id: string
  label: string
  floor: number
  format: (value: number) => string
  read: (fps: number) => number
  values: number[]
}

interface Memory {
  usedJSHeapSize: number
}

const round = (value: number) => String(Math.round(value))

const VITALS: ReadonlyArray<readonly [VitalName, string]> = [
  ['LCP', 'Largest Contentful Paint'],
  ['INP', 'Interaction to Next Paint'],
  ['CLS', 'Cumulative Layout Shift'],
  ['FCP', 'First Contentful Paint'],
  ['TTFB', 'Time to First Byte'],
]

const REVEAL = 'elements.revealObject'

const RATINGS = { good: 'Good', 'needs-improvement': 'Needs improvement', poor: 'Poor' }

/** The part of the page agent's object store that hands elements to the Elements panel. */
export interface ObjectStore {
  register(value: unknown, group: string): string
  release(objectId: string): void
}

const ms = (value: number) => (value < 1 ? '0 ms' : formatDuration(value))

const formatVital = (name: VitalName, value: number, digits = 2) =>
  name === 'CLS' ? value.toFixed(value && digits) : ms(value)

function Item(props: {
  label: string
  value: string
  rating?: Rating
  open?: boolean
  onToggle?: (open: boolean) => void
  children: JSX.Element
}) {
  return (
    <details
      class="perf-item"
      data-rating={props.rating}
      open={props.open}
      onToggle={(event) => props.onToggle?.(event.currentTarget.open)}
    >
      <summary>
        <span class="perf-name">{props.label}</span>
        <span class="perf-value">{props.value}</span>
      </summary>
      {props.children}
    </details>
  )
}

const memory = () => (performance as { memory?: Memory }).memory

export function PerformancePanel(props: {
  context: PluginContext
  collector: Collector
  store?: ObjectStore
}) {
  const { context, collector } = props
  // The command is declared by the Elements plugin, which this package does not depend on.
  const commands = context.commands as unknown as {
    has(id: string): boolean
    execute(id: string, objectId: string): Promise<void>
  }
  let blocked = 0
  const metrics: Metric[] = []
  const add = (
    id: string,
    label: string,
    floor: number,
    format: Metric['format'],
    read: Metric['read'],
  ) => metrics.push({ id, label, floor, format, read, values: [] })

  add('fps', 'Frames per second', 60, round, Math.round)
  if (memory()) add('heap', 'JS heap used', 1, formatBytes, () => memory()!.usedJSHeapSize)
  add('nodes', 'DOM nodes', 1, round, () => document.getElementsByTagName('*').length)
  const { longTasks } = collector
  if (longTasks) {
    add('blocking', 'Blocking time / s', 50, ms, () => {
      const before = blocked
      blocked = longTasks.blocking
      return blocked - before
    })
  }

  const [version, setVersion] = createSignal(0)
  const [vitals, setVitals] = createSignal(0)
  let hidden = context.storage.get<string[]>('hidden', [])

  const sampler = createSampler((fps) => {
    for (const { values, read } of metrics) {
      if (values.push(read(fps)) > HISTORY) values.shift()
    }
    setVersion(version() + 1)
  })
  const update = () => {
    if (context.ui.isActive() && document.visibilityState === 'visible') {
      blocked = longTasks?.blocking ?? 0
      sampler.start()
    } else sampler.stop()
  }
  update()
  document.addEventListener('visibilitychange', update)
  onCleanup(context.ui.onVisibilityChange(update))
  onCleanup(collector.subscribe(() => setVitals(vitals() + 1)))
  onCleanup(() => {
    document.removeEventListener('visibilitychange', update)
    sampler.stop()
  })

  const toggle = (id: string, open: boolean) => {
    hidden = hidden.filter((item) => item !== id)
    if (!open) hidden.push(id)
    context.storage.set('hidden', hidden)
  }
  const clear = () => {
    for (const metric of metrics) metric.values.length = 0
    setVersion(version() + 1)
  }

  const reveal = async (node: Node) => {
    const { store } = props
    const id = store?.register(node, 'hinano-performance')
    if (!id) return
    await commands.execute(REVEAL, id).catch(() => undefined)
    store!.release(id)
  }
  const rows = (item: LogItem, parts: LogItem['parts']): Array<[string, JSX.Element]> => [
    ...item.nodes.map((ref): [string, JSX.Element] => [
      'Element',
      <button
        type="button"
        class="v-node-link"
        title="Reveal in Elements panel"
        disabled={!commands.has(REVEAL) || !ref.get()?.isConnected}
        onClick={() => void reveal(ref.get()!)}
      >
        {ref.label}
      </button>,
    ]),
    ...parts.map(([label, time]): [string, string] => [label, ms(time)]),
  ]
  const status = (name: VitalName) => {
    const value = (vitals(), collector.vitals[name])
    if (value !== undefined) return `${formatVital(name, value)} · ${RATINGS[rate(name, value)]}`
    if (!collector.supports(name)) return 'Not supported in this browser'
    if (name === 'INP') return 'Waiting for an interaction'
    return collector.hidden ? 'Page was in the background' : 'Waiting for data'
  }

  return (
    <div class="perf">
      <Toolbar>
        <ToolbarButton label="Clear history" onClick={clear}>
          <ClearIcon />
        </ToolbarButton>
      </Toolbar>
      <div class="perf-body" tabindex="0" role="region" aria-label="Performance">
        <Section title="Web Vitals">
          <For each={VITALS}>
            {([name, title]) => {
              const value = () => (vitals(), collector.vitals[name])
              const [good, poor] = THRESHOLDS[name]
              return (
                <Item
                  label={`${name} ${title}`}
                  value={status(name)}
                  rating={value() === undefined ? undefined : rate(name, value()!)}
                >
                  <p class="muted">
                    Good up to {formatVital(name, good)}, poor above {formatVital(name, poor)}
                  </p>
                  <For each={(vitals(), collector.logs[name as LogName]?.slice().reverse())}>
                    {(item) => {
                      const amount = () => (vitals(), item.value)
                      const parts = createMemo(() => (vitals(), item.parts))
                      return (
                        <Item
                          label={`${name === 'INP' && amount() === collector.vitals.INP ? 'INP: ' : ''}${item.label}`}
                          value={formatVital(name, amount(), 4)}
                          rating={rate(name, amount())}
                        >
                          <KeyValueList items={rows(item, parts())} />
                        </Item>
                      )
                    }}
                  </For>
                </Item>
              )
            }}
          </For>
        </Section>
        <Section title="Performance monitor">
          <For each={metrics}>
            {(metric) => {
              const values = () => (version(), metric.values)
              const max = () => Math.max(metric.floor, ...values())
              const path = () => {
                const list = values()
                const start = HISTORY - list.length
                const top = max()
                const line = list.map((value, index) => `L${start + index} ${1 - value / top}`)
                return list.length ? `M${start} 1${line.join('')}V1Z` : ''
              }
              const value = () => {
                const list = values()
                return list.length
                  ? `${metric.format(list[list.length - 1]!)} (max ${metric.format(max())})`
                  : '–'
              }
              return (
                <Item
                  label={metric.label}
                  value={value()}
                  open={!hidden.includes(metric.id)}
                  onToggle={(open) => toggle(metric.id, open)}
                >
                  <svg
                    class="perf-svg"
                    viewBox={`0 0 ${HISTORY - 1} 1`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path vector-effect="non-scaling-stroke" d={path()} />
                  </svg>
                </Item>
              )
            }}
          </For>
          {longTasks && (
            <p class="muted">
              Long tasks: {(vitals(), longTasks.count)}, total blocking time:{' '}
              {ms((vitals(), longTasks.blocking))}
            </p>
          )}
        </Section>
      </div>
    </div>
  )
}
