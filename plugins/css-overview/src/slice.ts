/** Options for {@link runSliced}. */
export interface SliceOptions {
  /** Longest time to work before yielding to the page, in milliseconds. Defaults to `8`. */
  budget?: number
  /** Wait for idle time between slices instead of only yielding. */
  idle?: boolean
  /** Checked before every step; return `true` to abandon the work. */
  cancelled?: () => boolean
  /** Called after every slice, for progress. */
  onSlice?: () => void
}

function pause(idle: boolean): Promise<void> {
  return new Promise((resolve) => {
    if (idle && typeof requestIdleCallback === 'function')
      requestIdleCallback(() => resolve(), { timeout: 200 })
    else setTimeout(resolve, idle ? 16 : 0)
  })
}

/**
 * Runs a generator to its end in short slices, so long work does not freeze the page.
 *
 * @param work - The generator. Every `yield` is a point where it may be paused.
 * @param options - See {@link SliceOptions}.
 * @returns Resolves to the generator's return value, or `undefined` when it was cancelled.
 * Rejects when the generator throws.
 *
 * @example
 * const result = await runSliced(scan(), { cancelled: () => stopped })
 */
export async function runSliced<T>(
  work: Generator<unknown, T>,
  options: SliceOptions = {},
): Promise<T | undefined> {
  const { budget = 8, idle = false, cancelled = () => false, onSlice } = options
  let until = performance.now() + budget
  while (!cancelled()) {
    const step = work.next()
    if (step.done) return step.value
    if (performance.now() < until) continue
    onSlice?.()
    // oxlint-disable-next-line no-await-in-loop
    await pause(idle)
    until = performance.now() + budget
  }
  return undefined
}
