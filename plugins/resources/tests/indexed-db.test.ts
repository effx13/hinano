import 'fake-indexeddb/auto'
import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { indexedDbDomain } from '../src/agent'

let agent: Agent | undefined

afterEach(() => {
  agent?.dispose()
  agent = undefined
})

function setup() {
  agent = createAgent({ domains: [indexedDbDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  return { session: createSession(client), agent }
}

beforeAll(async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('shop', 3)
    request.onupgradeneeded = () => {
      const products = request.result.createObjectStore('products', { keyPath: 'id' })
      products.createIndex('by-name', 'name')
      request.result.createObjectStore('notes')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const transaction = db.transaction(['products', 'notes'], 'readwrite')
  for (let id = 1; id <= 25; id++) {
    transaction.objectStore('products').put({ id, name: `p${String(26 - id).padStart(2, '0')}` })
  }
  transaction.objectStore('notes').put('hello', 'greeting')
  await new Promise((resolve) => (transaction.oncomplete = resolve))
  db.close()
})

describe('IndexedDB', () => {
  it('lists databases and describes object stores', async () => {
    const { session } = setup()
    expect((await session.send('IndexedDB.requestDatabaseNames', {})).databaseNames).toContain(
      'shop',
    )

    const { databaseWithObjectStores } = await session.send('IndexedDB.requestDatabase', {
      databaseName: 'shop',
    })
    expect(databaseWithObjectStores.version).toBe(3)
    expect(databaseWithObjectStores.objectStores).toEqual([
      { name: 'notes', keyPath: null, autoIncrement: false, indexes: [] },
      {
        name: 'products',
        keyPath: 'id',
        autoIncrement: false,
        indexes: [{ name: 'by-name', keyPath: 'name', unique: false, multiEntry: false }],
      },
    ])
  })

  it('does not create missing databases', async () => {
    const { session } = setup()
    await expect(
      session.send('IndexedDB.requestDatabase', { databaseName: 'nope' }),
    ).rejects.toThrow('does not exist')
    expect((await session.send('IndexedDB.requestDatabaseNames', {})).databaseNames).not.toContain(
      'nope',
    )
  })

  it('reads pages of data as remote objects', async () => {
    const { session, agent: current } = setup()
    const first = await session.send('IndexedDB.requestData', {
      databaseName: 'shop',
      objectStoreName: 'products',
      skipCount: 0,
      pageSize: 10,
    })
    expect(first.totalCount).toBe(25)
    expect(first.hasMore).toBe(true)
    expect(first.objectStoreDataEntries[0]?.key).toMatchObject({ type: 'number', value: 1 })
    expect(first.objectStoreDataEntries[0]?.value.preview?.properties).toContainEqual({
      name: 'name',
      type: 'string',
      value: 'p25',
    })

    const objectId = first.objectStoreDataEntries[0]!.value.objectId!
    expect(current.store.has(objectId)).toBe(true)

    const last = await session.send('IndexedDB.requestData', {
      databaseName: 'shop',
      objectStoreName: 'products',
      indexName: 'by-name',
      skipCount: 20,
      pageSize: 10,
    })
    expect(last.hasMore).toBe(false)
    expect(last.objectStoreDataEntries.map((entry) => entry.key.value)).toEqual([
      'p21',
      'p22',
      'p23',
      'p24',
      'p25',
    ])
    expect(current.store.has(objectId)).toBe(false)
  })

  it('deletes entries, clears stores and deletes databases', async () => {
    const { session } = setup()
    const read = () =>
      session.send('IndexedDB.requestData', {
        databaseName: 'shop',
        objectStoreName: 'products',
        skipCount: 0,
        pageSize: 5,
      })

    const { objectStoreDataEntries } = await read()
    await session.send('IndexedDB.deleteObjectStoreEntry', {
      databaseName: 'shop',
      objectStoreName: 'products',
      primaryKey: objectStoreDataEntries[0]!.primaryKey,
    })
    expect((await read()).totalCount).toBe(24)

    await session.send('IndexedDB.clearObjectStore', {
      databaseName: 'shop',
      objectStoreName: 'products',
    })
    expect((await read()).totalCount).toBe(0)

    expect(await session.send('IndexedDB.deleteDatabase', { databaseName: 'shop' })).toEqual({})
    expect((await session.send('IndexedDB.requestDatabaseNames', {})).databaseNames).not.toContain(
      'shop',
    )
  })
})
