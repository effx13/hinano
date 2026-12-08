/**
 * Appends a sample to a history and drops the oldest ones beyond `capacity`.
 *
 * @param history - Samples, oldest first. Updated in place.
 * @param value - The new sample.
 * @param capacity - Most samples to keep.
 */
export function pushSample(history: number[], value: number, capacity: number): void {
  history.push(value)
  if (history.length > capacity) history.splice(0, history.length - capacity)
}

/**
 * SVG path data for a sparkline. The newest sample sits on the right edge and each sample
 * takes `width / (capacity - 1)`, so the line scrolls left as samples arrive and a short
 * history only covers the right part of the chart.
 *
 * @param values - Samples, oldest first. Non-finite values count as 0.
 * @param capacity - How many samples fit across the chart.
 * @param width - Chart width in user units.
 * @param height - Chart height in user units. `0` is drawn at the bottom.
 * @param max - The value drawn at the top. Larger samples are clamped to it.
 * @param area - Close the path along the bottom edge so it can be filled.
 * @returns The `d` attribute, or an empty string without samples.
 *
 * @example
 * sparkline([0, 30, 60], 3, 100, 20, 60) // 'M0 20L50 10L100 0'
 */
export function sparkline(
  values: readonly number[],
  capacity: number,
  width: number,
  height: number,
  max: number,
  area?: boolean,
): string {
  const count = Math.min(values.length, capacity)
  if (!count) return ''
  const step = capacity > 1 ? width / (capacity - 1) : 0
  const start = width - (count - 1) * step
  let path = ''
  for (let index = 0; index < count; index++) {
    const value = values[values.length - count + index]!
    const ratio = max > 0 && Number.isFinite(value) ? Math.min(Math.max(value / max, 0), 1) : 0
    path += `${index ? 'L' : 'M'}${round(start + index * step)} ${round(height - ratio * height)}`
  }
  return area ? `${path}V${height}H${round(start)}Z` : path
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
