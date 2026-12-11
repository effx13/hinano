import { formatBytes } from '@hinano/plugin-kit'

/** A value the monitor samples. */
export type MetricId =
  | 'fps'
  | 'busy'
  | 'heap'
  | 'elements'
  | 'requests'
  | 'transfer'
  | 'shifts'
  | 'iframes'

/** How a metric is labelled, scaled and formatted. */
export interface Metric {
  id: MetricId
  label: string
  /** The graph's top is at least this value, so small changes do not look dramatic. */
  floor: number
  /** Whether the graph is shown until the user picks otherwise. */
  shown: boolean
  format(value: number): string
}

/** Shown for a metric without samples. */
export const NONE = '-'

const whole = (value: number) => Math.round(value).toLocaleString('en-US')

/** Every metric, in display order. */
export const METRICS: readonly Metric[] = [
  { id: 'fps', label: 'Frames per second', floor: 60, shown: true, format: whole },
  {
    id: 'busy',
    label: 'Main thread busy',
    floor: 100,
    shown: true,
    format: (value) => `${whole(value)}%`,
  },
  {
    id: 'heap',
    label: 'JS heap size',
    floor: 1,
    shown: true,
    format: (value) => formatBytes(value),
  },
  { id: 'elements', label: 'DOM elements', floor: 10, shown: true, format: whole },
  { id: 'requests', label: 'Requests finished / s', floor: 5, shown: true, format: whole },
  {
    id: 'transfer',
    label: 'Downloaded / s',
    floor: 10_000,
    shown: false,
    format: (value) => formatBytes(Math.round(value)),
  },
  {
    id: 'shifts',
    label: 'Layout shift score / s',
    floor: 0.1,
    shown: false,
    format: (value) => value.toFixed(3),
  },
  { id: 'iframes', label: 'Document frames', floor: 2, shown: false, format: whole },
]

/**
 * Value at the top of a graph: the metric's floor, or a round number at or above the largest
 * sample.
 *
 * @param floor - The metric's floor.
 * @param max - Largest sample.
 * @returns The scale's maximum.
 */
export function scaleMax(floor: number, max: number): number {
  if (!(max > floor * 1.05)) return floor
  const power = 10 ** Math.floor(Math.log10(max))
  const step = [1, 1.2, 1.6, 2, 3, 4, 6, 8, 10].find((item) => item * power >= max) ?? 10
  return step * power
}

/**
 * Smallest and largest sample of a history, ignoring gaps.
 *
 * @param values - Samples, where `NaN` marks a gap.
 * @returns The range, or `undefined` without samples.
 */
export function range(values: readonly number[]): { min: number; max: number } | undefined {
  let min = Infinity
  let max = -Infinity
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  return max >= min ? { min, max } : undefined
}

/**
 * Newest sample of a history.
 *
 * @param values - Samples, where `NaN` marks a gap.
 * @returns The sample, or `undefined` when there is none.
 */
export function latest(values: readonly number[]): number | undefined {
  for (let index = values.length - 1; index >= 0; index--) {
    if (!Number.isNaN(values[index])) return values[index]
  }
  return undefined
}
