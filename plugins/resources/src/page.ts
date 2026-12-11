import type { PageCookie, Session } from '@hinano/protocol'
import type { Entry } from './ui/entries'

/** A cookie with the attributes the Cookie Store API reports, where the browser has it. */
export interface CookieEntry extends Entry {
  path?: string
  domain?: string | null
  /** Expiry as a timestamp in milliseconds. Session cookies have none. */
  expires?: number | null
  sameSite?: string
  secure?: boolean
}

interface StoredCookie extends Omit<CookieEntry, 'key' | 'id'> {
  name: string
}

/**
 * Adds the attributes the Cookie Store API reports to cookies from `document.cookie`. Cookies it
 * does not know stay without: it is missing in some browsers and on insecure pages, and follows
 * the URL the page loaded with rather than the current one.
 */
export async function withAttributes(cookies: readonly PageCookie[]): Promise<CookieEntry[]> {
  let stored: StoredCookie[] = []
  try {
    stored = await (
      globalThis as unknown as { cookieStore: { getAll(): Promise<StoredCookie[]> } }
    ).cookieStore.getAll()
  } catch {}

  return cookies.map(({ name, value }) => {
    const index = stored.findIndex((item) => item.name === name && item.value === value)
    const known = index < 0 ? undefined : stored.splice(index, 1)[0]
    return { ...known, key: name, value, id: [name, known?.domain, known?.path].join() }
  })
}

export interface CachedResponse {
  headers: Array<[string, string]>
  size: number
  json?: unknown
  text?: string
  image?: Blob
}

const MAX_TEXT = 200_000

/** Reads a cached response, with a body that can be shown when it is JSON, text or an image. */
export async function readCachedResponse(
  storage: CacheStorage,
  cacheName: string,
  url: string,
): Promise<CachedResponse> {
  const response = await storage.match(url, { cacheName, ignoreVary: true })
  if (!response) throw new Error('This entry is no longer in the cache.')
  const body = await response.blob()
  const cached: CachedResponse = { headers: Array.from(response.headers), size: body.size }
  const type = response.headers.get('content-type') ?? ''

  if (type.startsWith('image/')) cached.image = body
  else if (/json|text|script|xml/.test(type)) {
    const text = await body.text()
    if (/json/.test(type)) {
      try {
        cached.json = JSON.parse(text)
      } catch {}
    }
    cached.text = text.slice(0, MAX_TEXT)
  }
  return cached
}

/**
 * Clears local and session storage, cookies, IndexedDB and Cache Storage, and unregisters
 * service workers. Keys that start with `hinano:` are kept.
 */
export async function clearSiteData(session: Session): Promise<void> {
  for (const area of [localStorage, sessionStorage]) {
    for (const key of Object.keys(area)) if (!key.startsWith('hinano:')) area.removeItem(key)
  }

  const { registrations } = await session.send('Storage.getServiceWorkers', {})
  const { cookies } = await session.send('Storage.getCookies', {})
  const { databaseNames } = await session.send('IndexedDB.requestDatabaseNames', {})
  const { caches } = await session.send('CacheStorage.requestCacheNames', {})
  await Promise.all([
    ...registrations.map(({ scope }) => session.send('Storage.unregisterServiceWorker', { scope })),
    ...cookies.map(({ name }) => session.send('Storage.deleteCookie', { name })),
    ...databaseNames.map((databaseName) =>
      session.send('IndexedDB.deleteDatabase', { databaseName }),
    ),
    ...caches.map((cacheName) => session.send('CacheStorage.deleteCache', { cacheName })),
  ])
}
