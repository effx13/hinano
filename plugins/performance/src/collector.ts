import type { ShiftSources } from './own'
import { isOwnNode, isOwnSource } from './own'
import type { EventTiming, Interaction, InteractionTiming, VitalName } from './vitals'
import {
  addInteraction,
  createCls,
  inp,
  interactionSubparts,
  lcpSubparts,
  mergeEvent,
} from './vitals'

type Entry = PerformanceEntry &
  ShiftSources &
  EventTiming & {
    element?: Element | null
    target?: Node | null
    value: number
    hadRecentInput: boolean
    interactionId?: number
    url?: string
    id?: string
  }

/** A page element kept for display, without keeping it alive where `WeakRef` exists. */
export interface NodeRef {
  /** The element as `tag#id.class`, as it was when the entry came in. */
  label: string
  /** The element, unless it was garbage-collected. */
  get(): Node | undefined
}

/** A Web Vital with a log of what it is made of. */
export type LogName = 'LCP' | 'INP' | 'CLS'

/** An entry behind a Web Vital: the LCP paint, an interaction or a layout shift. */
export interface LogItem {
  label: string
  /** Milliseconds, or the score of a layout shift. */
  value: number
  /** Duration of each subpart. Empty for layout shifts. */
  parts: Array<[string, number]>
  /** The elements involved, as far as the browser tells. */
  nodes: NodeRef[]
}

/**
 * What the collector needs to know to leave hinano's own UI out of the Web Vitals. Browsers
 * hide elements inside a shadow root from performance entries (`target`, `element` and
 * `node` are `null`), so its interactions and paints are recognised by time instead.
 */
export interface OwnActivity {
  /**
   * `performance.now()` when hinano's UI could first have painted. Largest contentful paints
   * after it without an element are taken to be hinano's.
   */
  since: number
  /**
   * `timeStamp` of the pointer and keyboard events hinano's UI received. Event timing
   * entries starting at one of them are taken to be hinano's.
   */
  events: readonly number[]
  /** Interactions hinano's UI received, taken off the page's count for INP. */
  count?: number
}

/** Long tasks seen since the collector started, including buffered ones from before. */
export interface LongTasks {
  /** Tasks over 50 ms. */
  count: number
  /** Total blocking time: the sum of the time each task ran past 50 ms. */
  blocking: number
}

/**
 * Page-wide performance data gathered with `PerformanceObserver`, independent of any UI so
 * it keeps collecting while the panel is hidden.
 */
export interface Collector {
  /** Latest value of each Web Vital, in milliseconds except CLS. Missing until known. */
  readonly vitals: Readonly<Partial<Record<VitalName, number>>>
  /**
   * What each vital is made of, oldest first: the LCP paint, and the last 50 interactions and
   * layout shifts. Interactions faster than 104 ms are known only from the call on.
   */
  readonly logs: Readonly<Record<LogName, readonly LogItem[]>>
  /** Whether the page has been in the background, which ends FCP and LCP. */
  readonly hidden: boolean
  /** Long task totals, or `undefined` where the Long Tasks API is missing. */
  readonly longTasks: Readonly<LongTasks> | undefined
  /**
   * Whether this browser reports the entries a metric needs.
   *
   * @param name - The metric.
   */
  supports(name: VitalName): boolean
  /**
   * Calls `listener` after each batch of new entries.
   *
   * @returns A function that stops the notifications.
   */
  subscribe(listener: () => void): () => void
  /** Disconnects every observer and drops the listeners. Safe to call twice. */
  dispose(): void
}

const SOURCES: Readonly<Record<VitalName, string>> = {
  LCP: 'largest-contentful-paint',
  CLS: 'layout-shift',
  INP: 'event',
  FCP: 'paint',
  TTFB: 'navigation',
}

/**
 * Starts observing Web Vitals and long tasks. Every observer uses `buffered: true`, so
 * entries recorded before the call, back to page load, are included. Memory stays bounded:
 * running totals, the ten longest interactions and the last 50 interactions and shifts are kept.
 *
 * Entries caused by hinano's own UI are skipped: interactions whose target, layout shifts
 * whose moved regions, and largest contentful paints whose element are inside a `hinano-*`
 * element, plus what `own` identifies.
 *
 * @param own - What is known about hinano's own activity. Without it only entries that
 * expose a hinano element are skipped.
 * @returns The collector. Call `dispose` to stop observing.
 *
 * @remarks
 * CLS starts at `0` where layout shifts are supported, since no shift is a result too. The
 * other vitals stay missing until the browser reports them. Browsers buffer only
 * interactions of 104 ms and longer, so INP sees faster ones from the call on.
 *
 * As in Chrome, paints after the page first went to the background do not count towards FCP and
 * LCP, and a page restored from the back/forward cache starts over.
 *
 * @example
 * const collector = createCollector()
 * const stop = collector.subscribe(() => console.log(collector.vitals.LCP))
 */
export function createCollector(own?: OwnActivity): Collector {
  const vitals: Partial<Record<VitalName, number>> = {}
  const listeners = new Set<() => void>()
  const observers: PerformanceObserver[] = []
  const supported: readonly string[] =
    (typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes) || []
  const longest: Interaction[] = []
  const logs: Record<LogName, LogItem[]> = { LCP: [], INP: [], CLS: [] }
  const { responseStart = 0, activationStart: activation = 0 } = (performance.getEntriesByType(
    'navigation',
  )[0] ?? {}) as PerformanceNavigationTiming & { activationStart?: number }
  let cls = createCls()
  let skipped = 0
  let hiddenAt = Infinity
  let longTasks: LongTasks | undefined

  const changed = () => {
    for (const listener of listeners) listener()
  }
  const observe = (type: string, handle: (entry: Entry) => void, options?: object) => {
    if (!supported.includes(type)) return
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) handle(entry as Entry)
        changed()
      })
      observer.observe({ type, buffered: true, ...options })
      observers.push(observer)
    } catch {}
  }
  const since = (time: number) => Math.max(time - activation, 0)
  const total = () =>
    (performance as { interactionCount?: number }).interactionCount! - (own?.count || 0) || 0
  const onShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return
    hiddenAt = -1
    cls = createCls()
    longest.length = logs.LCP.length = logs.INP.length = logs.CLS.length = 0
    skipped = total()
    vitals.LCP = vitals.FCP = vitals.INP = undefined
    vitals.TTFB = 0
    vitals.CLS &&= 0
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        vitals.FCP = performance.now() - event.timeStamp
        if (supported.includes(SOURCES.LCP)) vitals.LCP = vitals.FCP
        changed()
      }),
    )
  }
  addEventListener('pageshow', onShow)

  if (responseStart > 0) vitals.TTFB = since(responseStart)
  observe('visibility-state', (entry) => {
    if (entry.name === 'hidden' && entry.startTime >= activation) {
      hiddenAt = Math.min(hiddenAt, entry.startTime)
    }
  })
  observe('paint', (entry) => {
    if (entry.name === 'first-contentful-paint' && entry.startTime < hiddenAt) {
      vitals.FCP = since(entry.startTime)
    }
  })
  observe('largest-contentful-paint', (entry) => {
    // hinano's UI paints no images and has no ids, so either one marks a page element that left the DOM.
    const ours = entry.element
      ? isOwnNode(entry.element)
      : !entry.url && !entry.id && own && entry.startTime >= own.since
    if (ours || entry.startTime >= hiddenAt) return
    const value = (vitals.LCP = since(entry.startTime))
    const resource = entry.url ? performance.getEntriesByName(entry.url, 'resource')[0] : undefined
    const nodes = refs(entry.element)
    const parts = lcpSubparts(
      value,
      vitals.TTFB ?? 0,
      resource as PerformanceResourceTiming | undefined,
      activation,
    )
    logs.LCP = [{ label: nodes[0]?.label ?? UNKNOWN, value, parts, nodes }]
  })
  if (supported.includes('layout-shift')) vitals.CLS = 0
  observe('layout-shift', (entry) => {
    const all = entry.sources ?? []
    const sources = all.filter((source) => !isOwnSource(source, document))
    if (entry.hadRecentInput || (all.length && !sources.length)) return
    vitals.CLS = cls.add(entry)
    const nodes = sources.flatMap((source) => refs(source.node))
    push(logs.CLS, { label: nodes[0]?.label ?? UNKNOWN, value: entry.value, parts: [], nodes })
  })
  const log: Array<LogItem & { id?: number; timing?: InteractionTiming }> = logs.INP
  const interaction = (entry: Entry) => {
    const id = entry.interactionId || 0
    if (!id || isOwnNode(entry.target) || own?.events.includes(entry.startTime)) return
    addInteraction(longest, id, entry.duration)
    vitals.INP = inp(longest, Math.max(total() - skipped, 0))
    const known = log.find((item) => item.id === id)
    const timing = mergeEvent(known?.timing, entry)
    const parts = interactionSubparts(timing)
    if (known) {
      const value = Math.max(known.value, entry.duration)
      Object.assign(known, { value, timing, parts })
      return
    }
    const nodes = refs(entry.target)
    const label = `${entry.name.startsWith('key') ? 'keyboard' : 'pointer'} ${nodes[0]?.label ?? ''}`
    push(log, { id, timing, label, value: entry.duration, parts, nodes })
  }
  observe('event', interaction, { durationThreshold: 16 })
  observe('first-input', interaction)
  if (supported.includes('longtask')) longTasks = { count: 0, blocking: 0 }
  observe('longtask', (entry) => {
    longTasks!.count++
    longTasks!.blocking += Math.max(entry.duration - 50, 0)
  })

  return {
    vitals,
    logs,
    get hidden() {
      return hiddenAt < Infinity
    },
    get longTasks() {
      return longTasks
    },
    supports: (name) => supported.includes(SOURCES[name]),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      for (const observer of observers) observer.disconnect()
      listeners.clear()
      removeEventListener('pageshow', onShow)
    },
  }
}

const MAX_LOG = 50
const UNKNOWN = 'Unknown element'

function push<T>(log: T[], item: T) {
  if (log.push(item) > MAX_LOG) log.shift()
}

function refs(node: Node | null | undefined): NodeRef[] {
  if (!node) return []
  const element = node as Element
  const { WeakRef } = globalThis as { WeakRef?: new (node: Node) => { deref(): Node | undefined } }
  const weak = WeakRef && new WeakRef(node)
  const name = (element.localName || node.nodeName) + (element.id ? `#${element.id}` : '')
  return [
    {
      label: [name, ...Array.from(element.classList ?? [])].join('.'),
      get: () => (weak ? weak.deref() : node),
    },
  ]
}
