const TIMEOUT = 15_000
const CACHE_LIMIT = 30_000_000

/** Reads files for the search without adding them to the Network log. */
export interface Reader {
  read(url: string): Promise<string>
  /** Tries files that could not be read again on the next search. */
  retry(): void
  /** Stops pending reads and removes the frame. Reading again starts a new one. */
  stop(): void
}

/**
 * Creates a reader that fetches from an empty frame inside `container`. The frame has its own
 * `fetch` and Resource Timing, so neither the page's fetch wrappers nor hinano's Network panel
 * see the requests.
 */
export function createReader(container: HTMLElement): Reader {
  const cache = new Map<string, Promise<string>>()
  const failed = new Set<string>()
  const pending = new Set<string>()
  let size = 0
  let frame: HTMLIFrameElement | undefined
  let ready: Promise<typeof fetch> | undefined
  let abort = new AbortController()

  const open = () =>
    new Promise<typeof fetch>((resolve) => {
      const element = container.ownerDocument.createElement('iframe')
      element.hidden = true
      element.title = 'Search file reader'
      const done = () => {
        clearTimeout(timer)
        try {
          const win = element.contentWindow as (Window & typeof globalThis) | null
          if (typeof win?.fetch === 'function') return resolve(win.fetch.bind(win))
        } catch {}
        resolve(fetch.bind(globalThis))
      }
      const timer = setTimeout(done, 500)
      element.addEventListener('load', done, { once: true })
      frame = element
      container.append(element)
    })

  const load = async (url: string) => {
    const { signal } = abort
    const request = await (ready ??= open())
    if (signal.aborted) throw new Error('Stopped')
    const own = new AbortController()
    const cancel = () => own.abort()
    signal.addEventListener('abort', cancel)
    const timer = setTimeout(cancel, TIMEOUT)
    try {
      const response = await request(url, {
        credentials: 'same-origin',
        cache: 'force-cache',
        signal: own.signal,
      }).catch(() => {
        throw new Error(
          own.signal.aborted
            ? 'Timed out'
            : new URL(url).origin === location.origin
              ? 'Request failed'
              : 'Another origin, not readable (CORS)',
        )
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.text()
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
  }

  return {
    read(url) {
      let result = cache.get(url)
      if (!result) {
        const { signal } = abort
        result = load(url)
        cache.set(url, result)
        pending.add(url)
        result.then(
          (text) => {
            if (signal.aborted) return
            pending.delete(url)
            size += text.length
            if (size > CACHE_LIMIT) {
              cache.clear()
              size = 0
            }
          },
          () => {
            if (signal.aborted) return
            pending.delete(url)
            failed.add(url)
          },
        )
      }
      return result
    },
    retry() {
      failed.forEach((url) => cache.delete(url))
      failed.clear()
    },
    stop() {
      abort.abort()
      abort = new AbortController()
      pending.forEach((url) => cache.delete(url))
      pending.clear()
      frame?.remove()
      frame = ready = undefined
    },
  }
}
