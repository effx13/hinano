/**
 * A rate-limited function returned by {@link debounce}, {@link throttle} and
 * {@link frameThrottle}. Calling it schedules the wrapped function with the latest arguments.
 */
export interface Scheduled<A extends unknown[]> {
  (...args: A): void
  /** Drops the pending call, if any. Call it in your cleanup so nothing runs after unmount. */
  cancel(): void
  /** Runs the pending call right now, if any, instead of waiting. */
  flush(): void
}

/**
 * Delays calls until `ms` have passed without another call, then runs once with the last
 * arguments. Use it for work that should wait until input settles, such as filtering while
 * the user types.
 *
 * @param fn - The function to delay.
 * @param ms - Quiet period in milliseconds.
 * @returns A scheduled wrapper with `cancel` and `flush`.
 *
 * @example
 * const search = debounce((text: string) => applyFilter(text), 200)
 * input.addEventListener('input', () => search(input.value))
 * return () => search.cancel()
 */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Scheduled<A> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: A | undefined
  const run = () => {
    timer = undefined
    const args = pending
    pending = undefined
    if (args) fn(...args)
  }
  const scheduled = (...args: A) => {
    pending = args
    clearTimeout(timer)
    timer = setTimeout(run, ms)
  }
  scheduled.cancel = () => {
    clearTimeout(timer)
    pending = undefined
  }
  scheduled.flush = () => {
    clearTimeout(timer)
    run()
  }
  return scheduled
}

/**
 * Runs at most once every `ms`. The first call runs immediately; calls during the wait are
 * collapsed into one trailing call with the most recent arguments, so the final state is
 * never lost. Use it for steady streams such as scroll handlers or incoming log entries.
 *
 * @param fn - The function to rate-limit.
 * @param ms - Minimum time between runs in milliseconds.
 * @returns A scheduled wrapper with `cancel` and `flush`.
 */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number): Scheduled<A> {
  let last = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: A | undefined
  const run = () => {
    timer = undefined
    last = Date.now()
    const args = pending
    pending = undefined
    if (args) fn(...args)
  }
  const scheduled = (...args: A) => {
    pending = args
    const wait = ms - (Date.now() - last)
    if (wait <= 0) run()
    else if (!timer) timer = setTimeout(run, wait)
  }
  scheduled.cancel = () => {
    clearTimeout(timer)
    timer = undefined
    pending = undefined
  }
  scheduled.flush = () => {
    clearTimeout(timer)
    run()
  }
  return scheduled
}

/**
 * Runs at most once per animation frame with the most recent arguments. Use it to batch DOM
 * updates from events that can fire many times per frame, such as pointer moves or resize
 * observations.
 *
 * @param fn - The function to rate-limit.
 * @returns A scheduled wrapper with `cancel` and `flush`.
 *
 * @remarks
 * Browsers pause `requestAnimationFrame` in background tabs, so a pending call waits until
 * the tab is visible again.
 */
export function frameThrottle<A extends unknown[]>(fn: (...args: A) => void): Scheduled<A> {
  let frame = 0
  let pending: A | undefined
  const run = () => {
    frame = 0
    const args = pending
    pending = undefined
    if (args) fn(...args)
  }
  const scheduled = (...args: A) => {
    pending = args
    if (!frame) frame = requestAnimationFrame(run)
  }
  scheduled.cancel = () => {
    cancelAnimationFrame(frame)
    frame = 0
    pending = undefined
  }
  scheduled.flush = () => {
    cancelAnimationFrame(frame)
    run()
  }
  return scheduled
}

/**
 * Resolves after `ms` milliseconds. It cannot be cancelled.
 *
 * @param ms - Delay in milliseconds.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * High-resolution timestamp in milliseconds for measuring durations, from
 * `performance.now()` with a fallback to `Date.now()`. Only differences between two values
 * are meaningful; use `Date.now()` for wall-clock times.
 */
export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}
