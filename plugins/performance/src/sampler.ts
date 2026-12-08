/** Starts and stops a {@link createSampler} loop. */
export interface Sampler {
  /** Starts counting frames and ticking every second. Does nothing while running. */
  start(): void
  /** Cancels the animation frame and the timer. Safe to call when stopped. */
  stop(): void
}

/**
 * Counts animation frames and reports the frame rate once a second, like the FPS meter in
 * Chrome's Performance monitor. Nothing runs until `start`, and `stop` leaves no frame
 * callback or timer behind.
 *
 * @param tick - Called every second with the frames per second since the previous tick.
 * @param interval - Milliseconds between ticks.
 * @returns The sampler.
 */
export function createSampler(tick: (fps: number) => void, interval = 1000): Sampler {
  let frame = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let frames = 0
  let last = 0
  const count = () => {
    frames++
    frame = requestAnimationFrame(count)
  }
  return {
    start() {
      if (timer !== undefined) return
      frames = 0
      last = performance.now()
      frame = requestAnimationFrame(count)
      timer = setInterval(() => {
        const now = performance.now()
        tick(now > last ? (frames * 1000) / (now - last) : 0)
        frames = 0
        last = now
      }, interval)
    },
    stop() {
      cancelAnimationFrame(frame)
      clearInterval(timer)
      timer = undefined
    },
  }
}
