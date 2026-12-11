import type { HookDefinition, HookHandle } from './types'

const KEY = '__SWR_DEVTOOLS_USE__'

/** The part of an SWR cache provider devtools rely on. */
export interface SwrCache {
  keys(): Iterable<string>
  get(key: string): unknown
  set(key: string, value: unknown): void
  delete(key: string): void
}

/** SWR's `mutate`, bound to one cache. */
export type SwrMutate = (key: string, ...rest: unknown[]) => Promise<unknown>

/** Handle of the `swr` early hook, from `context.hook('swr')`. */
export interface SwrHookHandle extends HookHandle {
  /**
   * The caches SWR hooks have rendered with and the `mutate` of each, least recently used
   * first. Only the last 9 are kept, so that caches of unmounted providers can be freed.
   */
  readonly caches: ReadonlyMap<SwrCache, SwrMutate>
  /** Called whenever an SWR hook renders, with its cache. It must not throw. */
  onUse?: (cache: SwrCache) => void
}

type SwrHook = (key: unknown, fetcher: unknown, config: SwrConfig) => unknown
type SwrConfig = { cache: SwrCache; mutate: SwrMutate }

export const swrHook: HookDefinition<SwrHookHandle> = {
  id: 'swr',
  install(target) {
    const host = target as unknown as Record<string, Array<(next: SwrHook) => SwrHook>>
    const caches = new Map<SwrCache, SwrMutate>()
    const handle: SwrHookHandle = { caches, detected: () => caches.size > 0 }
    ;(host[KEY] = host[KEY] || []).push((next) => (key, fetcher, config) => {
      caches.delete(config.cache)
      caches.set(config.cache, config.mutate)
      if (caches.size > 9) caches.delete(caches.keys().next().value!)
      handle.onUse?.(config.cache)
      return next(key, fetcher, config)
    })
    return handle
  },
}
