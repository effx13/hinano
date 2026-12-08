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
