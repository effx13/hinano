function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The user aborted a request.', 'AbortError')
}

/** Waits `ms`, or rejects with the abort reason as soon as `signal` aborts. */
export function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal))
    if (ms <= 0) return resolve()
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortReason(signal!))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

const STEP = 100

export interface Pacer {
  /** Whether downloads are limited at all. */
  limited(): boolean
  /** How many bytes to release at once, about 100 ms worth. */
  piece(): number
  /** Resolves once `bytes` fit through the pipe, which all requests share. */
  take(bytes: number, signal?: AbortSignal | null): Promise<void>
}

/** Paces downloads at `kbps()` kilobits per second, where `0` means no limit. */
export function createPacer(kbps: () => number): Pacer {
  let free = 0
  return {
    limited: () => kbps() > 0,
    piece: () => (kbps() > 0 ? Math.max(1, Math.round((kbps() * STEP) / 8)) : Infinity),
    take(bytes, signal) {
      const rate = kbps()
      if (!rate) {
        free = 0
        return wait(0, signal)
      }
      const now = Date.now()
      free = Math.max(now, free) + (bytes * 8) / rate
      return wait(free - now, signal)
    },
  }
}
