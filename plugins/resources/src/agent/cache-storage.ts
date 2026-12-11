import { defineDomain } from '@hinano/agent'
import type { CacheEntry } from '@hinano/protocol'

async function describe(cache: Cache, request: Request): Promise<CacheEntry> {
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

/**
 * Page-side `CacheStorage` protocol domain for the Cache API: lists cache names, reads entries
 * in pages (URL, method, status, content type and length), and deletes entries or whole caches.
 *
 * @remarks
 * Cache Storage exists only in secure contexts, so on plain `http:` pages (other than
 * `localhost`) `CacheStorage.requestCacheNames` reports `unsupported: true`. Entry methods never
 * create a cache; they fail when the named cache does not exist.
 *
 * @see {@link resourcesDomains}
 */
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

  return {
    names: ['CacheStorage'],
    handlers: {
      'CacheStorage.requestCacheNames': async () => {
        const caches = cachesOf()
        if (!caches) return { caches: [], unsupported: true }
        return { caches: (await caches.keys()).sort() }
      },

      'CacheStorage.requestEntries': async (params) => {
        const {
          cacheName,
          skipCount,
          pageSize,
          pathFilter = '',
        } = params as typeof params & {
          pathFilter?: string
        }
        const cache = await existing(cacheName)
        const requests = (await cache.keys()).filter(({ url }) => url.includes(pathFilter))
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
