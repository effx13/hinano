/** A rate-limited function with `cancel` and `flush` controls. */
export interface Scheduled<A extends unknown[]> {
  (...args: A): void
  cancel(): void
  flush(): void
}

/**
 * Delays calls until `ms` have passed without another call. Only the last arguments are
 * used.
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

/** Runs at most once every `ms`, always finishing with the most recent arguments. */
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

/** Runs at most once per animation frame with the most recent arguments. */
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

/** Resolves after `ms` milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** High-resolution timestamp in milliseconds, falling back to `Date.now()`. */
export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}
