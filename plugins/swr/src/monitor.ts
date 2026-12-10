import type { SwrCache, SwrHookHandle, SwrMutate } from '@hinano/hooks'
import { advance, createTrack, kindOf, toEntry } from './entry'
import type { SwrTrack } from './entry'

/** A cache being watched. */
export interface WatchedCache {
  /** Unique number, in the order caches were seen. */
  readonly id: number
  readonly cache: SwrCache
  readonly mutate: SwrMutate
  readonly tracks: Map<string, SwrTrack>
}

/** Watches the caches an app uses SWR with. */
export interface SwrMonitor {
  /** Watched caches, in the order they were seen. */
  caches(): WatchedCache[]
  /** Reads every cache again, for writes that did not go through `set`. */
  sweep(): void
  /** Calls `listener` soon after anything changed, batched. Returns a function that removes it. */
  subscribe(listener: () => void): () => void
  /**
   * Refetches a key, all pages of it for `useSWRInfinite`.
   *
   * @returns Whether a request started. Only a mounted hook with a fetcher can start one.
   */
  revalidate(watched: WatchedCache, key: string): boolean
  /**
   * Empties a key. Mounted hooks fetch it again, otherwise the entry is removed.
   *
   * @returns Whether a request started.
   */
  remove(watched: WatchedCache, key: string): Promise<boolean>
  /** Stops watching and restores the caches. */
  dispose(): void
}

const BATCH_MS = 60

// Patches the instance only, so other Maps on the page stay as they are.
function follow(cache: SwrCache, name: 'set' | 'delete', after: (key: string) => void) {
  const own = Object.getOwnPropertyDescriptor(cache, name)
  const original = cache[name] as (...args: unknown[]) => unknown
  let active = true
  const patched = function (this: unknown, ...args: unknown[]) {
    const result = original.apply(this, args)
    if (active) {
      try {
        after(args[0] as string)
      } catch {}
    }
    return result
  }
  const done = Reflect.defineProperty(cache, name, {
    value: patched,
    configurable: true,
    writable: true,
    enumerable: own?.enumerable ?? false,
  })
  return () => {
    active = false
    if (!done || cache[name] !== patched) return
    if (own) Reflect.defineProperty(cache, name, own)
    else Reflect.deleteProperty(cache, name)
  }
}

/**
 * Starts watching every cache the `swr` early hook has seen, and those it sees later.
 *
 * @param hook - Handle of the early hook.
 */
export function createMonitor(hook: SwrHookHandle): SwrMonitor {
  const watched = new Map<SwrCache, WatchedCache & { release(): void }>()
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let count = 0

  const notify = () => {
    if (!listeners.size) return
    timer ??= setTimeout(() => {
      timer = undefined
      listeners.forEach((listener) => listener())
    }, BATCH_MS)
  }

  const observe = (item: WatchedCache, key: string, now?: number) => {
    const entry = toEntry(item.cache.get(key))
    const track = item.tracks.get(key)
    if (!track) item.tracks.set(key, createTrack(entry, now))
    else if (!advance(track, entry, now ?? Date.now())) return
    notify()
  }

  const sweepCache = (item: WatchedCache, now?: number) => {
    try {
      const keys = new Set(item.cache.keys())
      keys.forEach((key) => observe(item, key, now))
      for (const key of item.tracks.keys()) {
        if (keys.has(key)) continue
        item.tracks.delete(key)
        notify()
      }
    } catch {}
  }

  const watch = (cache: SwrCache, mutate: SwrMutate) => {
    const tracks = new Map<string, SwrTrack>()
    const item = { id: ++count, cache, mutate, tracks, release() {} }
    watched.set(cache, item)
    sweepCache(item)
    const stops = [
      follow(cache, 'set', (key) => observe(item, key, Date.now())),
      follow(cache, 'delete', (key) => {
        if (tracks.delete(key)) notify()
      }),
    ]
    item.release = () => stops.forEach((stop) => stop())
    notify()
  }

  const sync = () => {
    for (const [cache, item] of watched) {
      if (hook.caches.has(cache)) continue
      item.release()
      watched.delete(cache)
      notify()
    }
    hook.caches.forEach((mutate, cache) => {
      if (!watched.has(cache)) watch(cache, mutate)
    })
  }

  const onUse = (cache: SwrCache) => {
    if (watched.has(cache)) return
    try {
      sync()
    } catch {}
  }

  sync()
  hook.onUse = onUse

  const refetchPages = ({ cache }: WatchedCache, key: string) => {
    if (kindOf(key) === 'infinite') cache.set(key, { ...toEntry(cache.get(key)), _i: true })
  }
  const started = ({ cache }: WatchedCache, key: string) => !!toEntry(cache.get(key)).isValidating

  return {
    caches: () => [...watched.values()],
    sweep: () => watched.forEach((item) => sweepCache(item, Date.now())),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    revalidate(item, key) {
      refetchPages(item, key)
      item.mutate(key).catch(() => undefined)
      return started(item, key)
    },
    async remove(item, key) {
      refetchPages(item, key)
      const request = item.mutate(key, undefined)
      const refetching = started(item, key)
      await request.catch(() => undefined)
      // SWR writes the key once more after mutate settles.
      await new Promise((resolve) => setTimeout(resolve))
      if (!refetching) {
        const { data, error, isValidating } = toEntry(item.cache.get(key))
        if (!isValidating && data === undefined && error === undefined) item.cache.delete(key)
      }
      return refetching
    },
    dispose() {
      clearTimeout(timer)
      listeners.clear()
      if (hook.onUse === onUse) hook.onUse = undefined
      watched.forEach((item) => item.release())
      watched.clear()
    },
  }
}
