import { defineDomain } from '@noah/agent'
import type { CacheEntry } from '@noah/protocol'

/** Page-side `CacheStorage` domain for the Cache API. */
export const cacheStorageDomain = defineDomain(({ target }) => {
  const cachesOf = (): CacheStorage | undefined =>
    (target as { caches?: CacheStorage }).caches ?? undefined

  const required = (): CacheStorage => {
    const caches = cachesOf()
    if (!caches) throw new Error('Cache Storage is not available on this page')
    return caches
  }

  const existing = async (name: string): Promise<Cache> => {
    const caches = required()
    if (!(await caches.has(name))) throw new Error(`Cache "${name}" does not exist`)
    return caches.open(name)
  }

  const describe = async (cache: Cache, request: Request): Promise<CacheEntry> => {
    const response = await cache.match(request)
    const length = Number(response?.headers.get('content-length'))

    return {
      requestURL: request.url,
      requestMethod: request.method,
      responseStatus: response?.status ?? 0,
      responseType: response?.type ?? '',
      contentType: response?.headers.get('content-type') ?? undefined,
      contentLength: Number.isFinite(length) && length > 0 ? length : undefined,
    }
  }

  return {
    names: ['CacheStorage'],
    handlers: {
      'CacheStorage.requestCacheNames': async () => {
        const caches = cachesOf()
        if (!caches) return { caches: [], unsupported: true }
        return { caches: (await caches.keys()).sort() }
      },

      'CacheStorage.requestEntries': async ({ cacheName, skipCount, pageSize }) => {
        const cache = await existing(cacheName)
        const requests = await cache.keys()
        const page = requests.slice(skipCount, skipCount + pageSize)
        const cacheDataEntries = await Promise.all(page.map((request) => describe(cache, request)))
        return { cacheDataEntries, returnCount: requests.length }
      },

      'CacheStorage.deleteEntry': async ({ cacheName, request }) => {
        const cache = await existing(cacheName)
        await cache.delete(request)
        return {}
      },

      'CacheStorage.deleteCache': async ({ cacheName }) => {
        await required().delete(cacheName)
        return {}
      },
    },
  }
})
