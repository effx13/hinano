import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { ProtocolEvents } from '@hinano/protocol'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  cookieDomains,
  cookiePaths,
  domStorageDomain,
  parseCookies,
  storageDomain,
} from '../src/agent'

let agent: Agent | undefined

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  agent?.dispose()
  agent = undefined
})

function setup(target?: typeof globalThis) {
  agent = createAgent({ target, domains: [domStorageDomain, storageDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  return createSession(client)
}

const local = { isLocalStorage: true }

function fakeWindow() {
  class FakeStorage {
    private items = new Map<string, string>()

    get length() {
      return this.items.size
    }

    key(index: number) {
      return Array.from(this.items.keys())[index] ?? null
    }

    getItem(key: string) {
      return this.items.get(key) ?? null
    }

    setItem(key: string, value: string) {
      this.items.set(key, String(value))
    }

    removeItem(key: string) {
      this.items.delete(key)
    }

    clear() {
      this.items.clear()
    }
  }

  const listeners = new Set<(event: Partial<StorageEvent>) => void>()
  const fake = {
    Storage: FakeStorage,
    localStorage: new FakeStorage(),
    sessionStorage: new FakeStorage(),
    listeners,
    addEventListener: (_type: string, listener: (event: Partial<StorageEvent>) => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: Partial<StorageEvent>) => void) =>
      listeners.delete(listener),
    emitStorage: (event: Partial<StorageEvent>) => listeners.forEach((listener) => listener(event)),
  }
  return fake as typeof fake & typeof globalThis
}

describe('DOMStorage', () => {
  it('lists, sets and removes items', async () => {
    const session = setup()
    localStorage.setItem('a', '1')
    await session.send('DOMStorage.setDOMStorageItem', { storageId: local, key: 'b', value: '2' })
    expect(
      (await session.send('DOMStorage.getDOMStorageItems', { storageId: local })).entries,
    ).toEqual([
      ['a', '1'],
      ['b', '2'],
    ])

    await session.send('DOMStorage.removeDOMStorageItem', { storageId: local, key: 'a' })
    expect(localStorage.getItem('a')).toBeNull()
  })

  it('reports page writes only while enabled', async () => {
    const fake = fakeWindow()
    const session = setup(fake)
    const events: Array<[string, unknown]> = []
    const names = [
      'DOMStorage.domStorageItemAdded',
      'DOMStorage.domStorageItemUpdated',
      'DOMStorage.domStorageItemRemoved',
      'DOMStorage.domStorageItemsCleared',
    ] as const
    names.forEach((name) =>
      session.on(name, (params: ProtocolEvents[typeof name]) => events.push([name, params])),
    )
    const original = fake.Storage.prototype.setItem

    fake.localStorage.setItem('before', 'x')
    await session.send('DOMStorage.enable', {})
    expect(fake.Storage.prototype.setItem).not.toBe(original)

    fake.localStorage.setItem('k', 'v1')
    fake.localStorage.setItem('k', 'v2')
    fake.sessionStorage.setItem('s', '1')
    fake.localStorage.removeItem('k')
    fake.localStorage.removeItem('missing')
    fake.localStorage.clear()
    fake.emitStorage({
      storageArea: fake.localStorage,
      key: 'other',
      oldValue: null,
      newValue: 'tab',
    })
    await Promise.resolve()

    expect(events).toEqual([
      ['DOMStorage.domStorageItemAdded', { storageId: local, key: 'k', newValue: 'v1' }],
      [
        'DOMStorage.domStorageItemUpdated',
        { storageId: local, key: 'k', oldValue: 'v1', newValue: 'v2' },
      ],
      [
        'DOMStorage.domStorageItemAdded',
        { storageId: { isLocalStorage: false }, key: 's', newValue: '1' },
      ],
      ['DOMStorage.domStorageItemRemoved', { storageId: local, key: 'k' }],
      ['DOMStorage.domStorageItemsCleared', { storageId: local }],
      ['DOMStorage.domStorageItemAdded', { storageId: local, key: 'other', newValue: 'tab' }],
    ])

    await session.send('DOMStorage.disable', {})
    expect(fake.Storage.prototype.setItem).toBe(original)
    expect(fake.listeners.size).toBe(0)
  })

  it('keeps the page error when a write fails', async () => {
    const fake = fakeWindow()
    fake.Storage.prototype.setItem = () => {
      throw new Error('full')
    }
    const session = setup(fake)
    const events: unknown[] = []
    session.on('DOMStorage.domStorageItemAdded', (event) => events.push(event))
    await session.send('DOMStorage.enable', {})

    expect(() => fake.localStorage.setItem('x', 'y')).toThrow('full')
    expect(events).toEqual([])
  })
})

describe('cookies', () => {
  it('parses document.cookie', () => {
    expect(parseCookies('a=1; b=x=y;  c=')).toEqual([
      { name: 'a', value: '1' },
      { name: 'b', value: 'x=y' },
      { name: 'c', value: '' },
    ])
  })

  it('lists candidate paths and domains for deletion', () => {
    expect(cookiePaths('/a/b')).toEqual(['/', '/a', '/a/', '/a/b', '/a/b/'])
    expect(cookieDomains('localhost')).toEqual([undefined, 'localhost'])
    expect(cookieDomains('app.example.com')).toEqual([
      undefined,
      'app.example.com',
      '.app.example.com',
      'example.com',
      '.example.com',
    ])
  })

  it('sets, lists and deletes cookies', async () => {
    const session = setup()
    expect(await session.send('Storage.setCookie', { name: 'token', value: 'a b;c' })).toEqual({
      success: true,
    })
    const { cookies } = await session.send('Storage.getCookies', {})
    expect(cookies).toContainEqual({ name: 'token', value: 'a%20b%3Bc' })

    expect(await session.send('Storage.deleteCookie', { name: 'token' })).toEqual({ deleted: true })
    expect(document.cookie).not.toContain('token=')
  })

  it('rejects invalid names', async () => {
    await expect(setup().send('Storage.setCookie', { name: 'a b', value: '1' })).rejects.toThrow(
      'Invalid cookie name',
    )
  })

  it('reports missing storage APIs as unsupported', async () => {
    const session = setup()
    const workers = await session.send('Storage.getServiceWorkers', {})
    expect(workers.registrations).toEqual([])
  })
})
