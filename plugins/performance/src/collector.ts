import type { ShiftSources } from './own'
import { isOwnNode, isOwnShift } from './own'
import type { Interaction, VitalName } from './vitals'
import { addInteraction, createCls, inp } from './vitals'

type Entry = PerformanceEntry &
  ShiftSources & {
    element?: Element | null
    target?: Node | null
    value?: number
    hadRecentInput?: boolean
    interactionId?: number
    responseStart?: number
    activationStart?: number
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
 * only running totals and the ten longest interactions are kept.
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
  const cls = createCls()
  const longest: Interaction[] = []
  let interactions = 0
  let lastInteraction = 0
  let activation = 0
  let longTasks: LongTasks | undefined

  const observe = (type: string, handle: (entry: Entry) => void, options?: object) => {
    if (!supported.includes(type)) return
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) handle(entry as Entry)
        for (const listener of listeners) listener()
      })
      observer.observe({ type, buffered: true, ...options })
      observers.push(observer)
    } catch {}
  }
  const since = (time: number) => Math.max(time - activation, 0)

  observe('navigation', (entry) => {
    activation = entry.activationStart || 0
    if (entry.responseStart) vitals.TTFB = since(entry.responseStart)
  })
  observe('paint', (entry) => {
    if (entry.name === 'first-contentful-paint') vitals.FCP = since(entry.startTime)
  })
  observe('largest-contentful-paint', (entry) => {
    const lcp = entry as Entry & { url?: string; id?: string }
    // hinano's UI paints no images and has no ids, so either one marks a page element that left the DOM.
    const ours = entry.element
      ? isOwnNode(entry.element)
      : !lcp.url && !lcp.id && own && entry.startTime >= own.since
    if (!ours) vitals.LCP = since(entry.startTime)
  })
  if (supported.includes('layout-shift')) vitals.CLS = 0
  observe('layout-shift', (entry) => {
    if (isOwnShift(entry, document)) return
    vitals.CLS = cls.add(entry as Entry & { value: number; hadRecentInput: boolean })
  })
  const interaction = (entry: Entry) => {
    if (isOwnNode(entry.target) || own?.events.includes(entry.startTime)) return
    const id = entry.interactionId || 0
    if (id > lastInteraction) {
      lastInteraction = id
      interactions++
    }
    addInteraction(longest, id, entry.duration)
    const count = (performance as { interactionCount?: number }).interactionCount
    vitals.INP = inp(longest, typeof count === 'number' ? count : interactions)
  }
  observe('event', interaction, { durationThreshold: 40 })
  observe('first-input', interaction)
  if (supported.includes('longtask')) longTasks = { count: 0, blocking: 0 }
  observe('longtask', (entry) => {
    longTasks!.count++
    longTasks!.blocking += Math.max(entry.duration - 50, 0)
  })

  return {
    vitals,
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
      observers.length = 0
      listeners.clear()
    },
  }
}
