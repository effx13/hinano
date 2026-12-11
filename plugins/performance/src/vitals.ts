/** A Core Web Vital or one of the supporting load metrics the panel reports. */
export type VitalName = 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB'

/** How a value compares with the thresholds published at web.dev/vitals. */
export type Rating = 'good' | 'needs-improvement' | 'poor'

/**
 * Upper bounds of the good and needs improvement ranges for each metric. Times are in
 * milliseconds; CLS is unitless.
 */
export const THRESHOLDS: Readonly<Record<VitalName, readonly [number, number]>> = {
  LCP: [2500, 4000],
  CLS: [0.1, 0.25],
  INP: [200, 500],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
}

/**
 * Rates a metric value. Values equal to a bound fall in the better range, as in the
 * `web-vitals` library.
 *
 * @param name - The metric.
 * @param value - Its value, in milliseconds except for CLS.
 * @returns `good`, `needs-improvement` or `poor`.
 *
 * @example
 * rate('LCP', 2600) // 'needs-improvement'
 */
export function rate(name: VitalName, value: number): Rating {
  const [good, poor] = THRESHOLDS[name]
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor'
}

/** The part of a `layout-shift` entry that CLS needs. */
export interface LayoutShift {
  value: number
  startTime: number
  hadRecentInput: boolean
}

/**
 * Cumulative Layout Shift with session windows: shifts less than 1 second apart and within 5
 * seconds of the window's first shift add up, and CLS is the largest window. Shifts right
 * after user input are ignored.
 *
 * @returns An accumulator whose `add` takes shifts in time order and returns the CLS so far.
 *
 * @example
 * const cls = createCls()
 * cls.add({ value: 0.05, startTime: 100, hadRecentInput: false }) // 0.05
 */
export function createCls(): { add(shift: LayoutShift): number } {
  let max = 0
  let sum = 0
  let first = -Infinity
  let last = -Infinity
  return {
    add(shift) {
      if (!shift.hadRecentInput) {
        if (shift.startTime - last < 1000 && shift.startTime - first < 5000) sum += shift.value
        else {
          sum = shift.value
          first = shift.startTime
        }
        last = shift.startTime
        if (sum > max) max = sum
      }
      return max
    },
  }
}

/** One user interaction: the longest event duration seen for its `interactionId`. */
export interface Interaction {
  id: number
  duration: number
}

/** How many of the longest interactions {@link addInteraction} keeps. */
export const MAX_INTERACTIONS = 10

/**
 * Records an event timing entry in a list of the longest interactions, longest first. An
 * entry for an interaction already in the list only raises its duration. The list never
 * grows past {@link MAX_INTERACTIONS}, which is enough for the INP estimate of pages with
 * up to 500 interactions and close for more.
 *
 * @param longest - The list to update in place.
 * @param id - The entry's `interactionId`. Entries with `0` are not interactions and are
 * ignored.
 * @param duration - The entry's `duration` in milliseconds.
 */
export function addInteraction(longest: Interaction[], id: number, duration: number): void {
  if (!id) return
  const known = longest.find((item) => item.id === id)
  if (known) known.duration = Math.max(known.duration, duration)
  else {
    const shortest = longest[longest.length - 1]
    if (longest.length >= MAX_INTERACTIONS && shortest && shortest.duration >= duration) return
    longest.push({ id, duration })
  }
  longest.sort((a, b) => b.duration - a.duration)
  longest.length = Math.min(longest.length, MAX_INTERACTIONS)
}

/**
 * Interaction to Next Paint: roughly the 98th percentile interaction latency, which skips
 * one of the slowest interactions for every 50 on the page.
 *
 * @param longest - The longest interactions, longest first, from {@link addInteraction}.
 * @param count - How many interactions the page had in total.
 * @returns The INP in milliseconds, or `undefined` before the first interaction.
 */
export function inp(longest: readonly Interaction[], count: number): number | undefined {
  if (!longest.length) return undefined
  return longest[Math.min(longest.length - 1, Math.floor(count / 50))]!.duration
}

/** The load of an LCP image, from its resource timing entry. All times in milliseconds. */
export interface LcpResource {
  startTime: number
  requestStart: number
  responseEnd: number
}

/**
 * Splits LCP into the parts Chrome shows, which add up to it: time to first byte, resource load
 * delay, resource load duration and element render delay. Without a resource, as for text, the
 * two resource parts are left out.
 *
 * @param lcp - The LCP in milliseconds.
 * @param ttfb - The TTFB in milliseconds.
 * @param resource - Resource timing of the LCP image, if it was loaded over the network.
 * @param activation - When a prerendered page was activated, else `0`. `lcp` and `ttfb` already
 * count from it; the resource times do not.
 * @returns Label and duration pairs, in order.
 *
 * @example
 * lcpSubparts(900, 200) // [['Time to first byte', 200], ['Element render delay', 700]]
 */
export function lcpSubparts(
  lcp: number,
  ttfb: number,
  resource?: LcpResource,
  activation = 0,
): Array<[string, number]> {
  const parts: Array<[string, number]> = [['Time to first byte', Math.min(ttfb, lcp)]]
  let end = parts[0]![1]
  const add = (label: string, time: number) => {
    const next = Math.min(Math.max(time, end), lcp)
    parts.push([label, next - end])
    end = next
  }
  if (resource) {
    add('Resource load delay', (resource.requestStart || resource.startTime) - activation)
    add('Resource load duration', resource.responseEnd - activation)
  }
  add('Element render delay', lcp)
  return parts
}

/** When an interaction's events ran and painted. All times in milliseconds. */
export interface InteractionTiming {
  startTime: number
  processingStart: number
  processingEnd: number
  /** When the frame after the events was painted. */
  paint: number
}

/** The fields of an event timing entry an interaction is made of. */
export type EventTiming = Pick<
  PerformanceEventTiming,
  'startTime' | 'duration' | 'processingStart' | 'processingEnd'
>

/**
 * Combines the events of one interaction. The slowest counts, and events painted in the same
 * frame, such as `pointerup` and `click`, count as one whose processing spans both. Browsers
 * round `duration` to 8 ms, so paints closer than that are taken to be the same.
 *
 * @param known - The timing so far, if this is not the interaction's first event.
 * @param entry - Event timing entry of the next event.
 * @returns The combined timing.
 */
export function mergeEvent(
  known: InteractionTiming | undefined,
  entry: EventTiming,
): InteractionTiming {
  const { startTime, duration, processingStart, processingEnd } = entry
  const next = { startTime, processingStart, processingEnd, paint: startTime + duration }
  if (!known) return next
  if (Math.abs(known.paint - next.paint) >= 8) {
    return duration > known.paint - known.startTime ? next : known
  }
  return {
    startTime: Math.min(known.startTime, startTime),
    processingStart: Math.min(known.processingStart, processingStart),
    processingEnd: Math.max(known.processingEnd, processingEnd),
    paint: Math.max(known.paint, next.paint),
  }
}

/**
 * Splits an interaction into the parts Chrome shows: input delay, processing duration and
 * presentation delay.
 *
 * @param timing - The interaction, from {@link mergeEvent}.
 * @returns Label and duration pairs, in order.
 */
export function interactionSubparts(timing: InteractionTiming): Array<[string, number]> {
  const { startTime, processingStart, paint } = timing
  const end = Math.max(Math.min(timing.processingEnd, paint), processingStart)
  return [
    ['Input delay', processingStart - startTime],
    ['Processing duration', end - processingStart],
    ['Presentation delay', Math.max(paint - end, 0)],
  ]
}
