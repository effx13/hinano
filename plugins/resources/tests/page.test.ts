import type { Session } from '@hinano/protocol'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSiteData, readCachedResponse, withAttributes } from '../src/page'

afterEach(() => vi.unstubAllGlobals())

const stubCookies = (getAll: () => Promise<unknown>) => vi.stubGlobal('cookieStore', { getAll })

describe('withAttributes', () => {
  const plain = [
    { name: 'a', value: '1' },
    { name: 'a', value: '2' },
    { name: 'b', value: '3' },
  ]

  it('tells apart cookies with the same name on different paths', async () => {
    stubCookies(async () => [
      { name: 'a', value: '2', path: '/x', domain: 'example.com', secure: true },
      { name: 'a', value: '1', path: '/', domain: null, expires: 5, sameSite: 'lax' },
    ])
    const cookies = await withAttributes(plain)
    expect(cookies[0]).toMatchObject({ key: 'a', value: '1', path: '/', expires: 5 })
    expect(cookies[1]).toMatchObject({ key: 'a', value: '2', path: '/x', domain: 'example.com' })
    expect(cookies[2]).toMatchObject({ key: 'b', value: '3' })
    expect(cookies[2]!.path).toBeUndefined()
    expect(new Set(cookies.map((cookie) => cookie.id)).size).toBe(3)
  })

  it('lists cookies without attributes when the API is missing or refuses', async () => {
    const expected = plain.map(({ name, value }) => expect.objectContaining({ key: name, value }))
    vi.stubGlobal('cookieStore', undefined)
    expect(await withAttributes(plain)).toEqual(expected)
    stubCookies(() => Promise.reject(new Error('denied')))
    expect(await withAttributes(plain)).toEqual(expected)
  })
})

describe('readCachedResponse', () => {
  const read = (response?: Response) =>
    readCachedResponse({ match: async () => response } as unknown as CacheStorage, 'v1', '/a')

  it('parses JSON and keeps the text of broken JSON', async () => {
    const headers = { 'content-type': 'application/json' }
    const good = await read(new Response('{"a":1}', { headers }))
    expect(good).toMatchObject({ json: { a: 1 }, size: 7 })
    expect(good.headers).toContainEqual(['content-type', 'application/json'])

    const broken = await read(new Response('{"a"', { headers }))
    expect(broken.json).toBeUndefined()
    expect(broken.text).toBe('{"a"')
  })

  it('returns images as a blob and leaves other data out', async () => {
    const image = await read(new Response('x', { headers: { 'content-type': 'image/png' } }))
    expect(image.image).toBeDefined()
    const binary = await read(new Response('x', { headers: { 'content-type': 'font/woff2' } }))
    expect(binary).toMatchObject({ size: 1 })
    expect(binary.text).toBeUndefined()
  })

  it('reports an entry that is gone', async () => {
    await expect(read()).rejects.toThrow('no longer in the cache')
  })
})

describe('clearSiteData', () => {
  it('clears everything but hinano settings', async () => {
    localStorage.setItem('app', '1')
    localStorage.setItem('hinano:settings', '{}')
    sessionStorage.setItem('app', '1')
    const sent: string[] = []
    const replies: Record<string, unknown> = {
      'Storage.getServiceWorkers': { registrations: [{ scope: '/' }] },
      'Storage.getCookies': { cookies: [{ name: 'c', value: '' }] },
      'IndexedDB.requestDatabaseNames': { databaseNames: ['db'] },
      'CacheStorage.requestCacheNames': { caches: ['v1'] },
    }
    const send = async (method: string, params: object) => {
      if (Object.keys(params).length) sent.push(`${method} ${JSON.stringify(params)}`)
      return replies[method] ?? {}
    }

    await clearSiteData({ send } as unknown as Session)

    expect(Object.keys(localStorage)).toEqual(['hinano:settings'])
    expect(sessionStorage.length).toBe(0)
    expect(sent.sort()).toEqual([
      'CacheStorage.deleteCache {"cacheName":"v1"}',
      'IndexedDB.deleteDatabase {"databaseName":"db"}',
      'Storage.deleteCookie {"name":"c"}',
      'Storage.unregisterServiceWorker {"scope":"/"}',
    ])
  })
})
