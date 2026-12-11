import { createElementCounter } from './dom'
import type { MetricId } from './metrics'
import { METRICS } from './metrics'
import type { ShiftSources } from './own'
import { isOwnShift } from './own'

/** Milliseconds between samples. */
export const INTERVAL = 1000

/** Samples kept per metric, two minutes' worth. */
export const HISTORY = 120

const PROBE = 50
const PROBE_JITTER = 5

/** Samples the page's performance while started. */
export interface Monitor {
  /** Samples of each metric, oldest first. `NaN` marks a time the monitor was stopped. */
  readonly history: Readonly<Record<MetricId, readonly number[]>>
  /** Whether the `busy` metric is estimated from late timers. */
  readonly estimated: boolean
  /** Whether this browser can report a metric. */
  supports(id: MetricId): boolean
  /** Starts sampling. Does nothing while running. */
  start(): void
  /** Stops every timer, frame callback and observer. */
  stop(): void
  /** Drops all samples. */
  clear(): void
}

/**
 * Adds a sample to a history, dropping the oldest ones past {@link HISTORY}.
 *
 * @param values - History, updated in place.
 * @param value - New sample.
 * @param times - How many intervals the sample covers.
 */
export function push(values: number[], value: number, times = 1): void {
  for (let index = 0; index < times; index++) values.push(value)
  if (values.length > HISTORY) values.splice(0, values.length - HISTORY)
}

/**
 * Share of a time window during which the main thread was busy.
 *
 * @param busy - Busy milliseconds.
 * @param elapsed - Length of the window in milliseconds.
 * @returns A percentage from 0 to 100.
 */
export function busyPercent(busy: number, elapsed: number): number {
  return elapsed > 0 ? Math.min(Math.max((busy / elapsed) * 100, 0), 100) : 0
}

/**
 * Counts the documents of a page: the page itself and its frames at any depth, cross-origin
 * ones included.
 *
 * @param win - Window of the page or frame to start from.
 * @returns The number of documents.
 */
export function countFrames(win: Pick<Window, 'length'>): number {
  let count = 1
  for (let index = 0; index < win.length; index++) {
    const frame = (win as Window)[index]
    // A page can replace `length` with a global of its own.
    if (!frame) break
    count += countFrames(frame)
  }
  return count
}

/**
 * Creates a monitor of `win`. Nothing runs until `start`.
 *
 * The frame rate counts animation frames. Main-thread time is the length of the long tasks
 * in the window where the browser reports them, and otherwise the total lateness of a
 * timer that should fire every 50 ms. A sample that comes late, because the page blocked,
 * fills every second it covers.
 *
 * @param win - Page window.
 * @param onSample - Called after each sample.
 * @returns The monitor.
 */
export function createMonitor(win: Window & typeof globalThis, onSample: () => void): Monitor {
  const { performance: perf, document: doc } = win
  const types = win.PerformanceObserver?.supportedEntryTypes ?? []
  const heap = () => (perf as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize
  const estimated = !types.includes('longtask')
  const resources = types.includes('resource')
  const supported: Record<MetricId, boolean> = {
    fps: true,
    busy: true,
    heap: typeof heap() === 'number',
    elements: true,
    requests: resources,
    transfer: resources && 'transferSize' in (win.PerformanceResourceTiming?.prototype ?? {}),
    shifts: types.includes('layout-shift'),
    iframes: true,
  }
  const history = Object.fromEntries(METRICS.map(({ id }) => [id, []])) as unknown as Record<
    MetricId,
    number[]
  >
  const countElements = createElementCounter(doc)

  let timer: number | undefined
  let probe = 0
  let frame = 0
  let last = 0
  let frames = 0
  let busy = 0
  let requests = 0
  let bytes = 0
  let shifts = 0
  let observers: Array<{ flush(): void; stop(): void }> = []

  const observe = (type: string, handle: (entry: PerformanceEntry) => void) => {
    const read = (entries: PerformanceEntryList) => entries.forEach(handle)
    try {
      const observer = new win.PerformanceObserver((list) => read(list.getEntries()))
      observer.observe({ type })
      observers.push({
        flush: () => read(observer.takeRecords()),
        stop: () => observer.disconnect(),
      })
    } catch {}
  }
  const onFrame = () => {
    frames++
    frame = win.requestAnimationFrame(onFrame)
  }
  const runProbe = () => {
    const due = perf.now() + PROBE
    probe = win.setTimeout(() => {
      const late = perf.now() - Math.max(due, last)
      if (late > PROBE_JITTER) busy += late
      runProbe()
    }, PROBE)
  }
  const reset = (now: number) => {
    last = now
    frames = busy = requests = bytes = shifts = 0
  }

  const sample = () => {
    for (const observer of observers) observer.flush()
    const now = perf.now()
    const elapsed = now - last
    const times = Math.min(Math.max(Math.round(elapsed / INTERVAL), 1), HISTORY)
    const perSecond = (value: number) => (value * 1000) / elapsed
    const values: Record<MetricId, number> = {
      fps: perSecond(frames),
      busy: busyPercent(busy, elapsed),
      heap: heap() ?? NaN,
      elements: countElements(),
      requests: perSecond(requests),
      transfer: perSecond(bytes),
      shifts: perSecond(shifts),
      iframes: countFrames(win),
    }
    for (const { id } of METRICS) if (supported[id]) push(history[id], values[id], times)
    reset(now)
    onSample()
  }

  return {
    history,
    estimated,
    supports: (id) => supported[id],
    start() {
      if (timer !== undefined) return
      for (const { id } of METRICS) if (history[id].length) push(history[id], NaN)
      reset(perf.now())
      if (estimated) runProbe()
      else {
        observe('longtask', ({ startTime, duration }) => {
          busy += Math.max(startTime + duration - Math.max(startTime, last), 0)
        })
      }
      if (resources) {
        observe('resource', (entry) => {
          requests++
          bytes += (entry as PerformanceResourceTiming).transferSize || 0
        })
      }
      if (supported.shifts) {
        observe('layout-shift', (entry) => {
          const shift = entry as PerformanceEntry &
            ShiftSources & { value: number; hadRecentInput?: boolean }
          if (!shift.hadRecentInput && !isOwnShift(shift, doc)) shifts += shift.value
        })
      }
      frame = win.requestAnimationFrame(onFrame)
      timer = win.setInterval(sample, INTERVAL)
    },
    stop() {
      win.clearInterval(timer)
      win.clearTimeout(probe)
      win.cancelAnimationFrame(frame)
      for (const observer of observers) observer.stop()
      timer = undefined
      observers = []
    },
    clear() {
      for (const { id } of METRICS) history[id].length = 0
    },
  }
}
