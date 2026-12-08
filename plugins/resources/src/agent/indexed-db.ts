import { defineDomain, serialize } from '@hinano/agent'
import { INDEXED_DB_OBJECT_GROUP } from '@hinano/protocol'
import type { DataEntry, DatabaseWithObjectStores, RemoteObject } from '@hinano/protocol'

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'))
  })
}

function plainKeyPath(keyPath: string | string[] | null): string | string[] | null {
  return Array.isArray(keyPath) ? Array.from(keyPath) : keyPath
}

/**
 * Page-side `IndexedDB` protocol domain: lists databases with their object stores and indexes,
 * reads records in pages from a store or index, and deletes records, clears stores or deletes
 * databases.
 *
 * @remarks
 * Inspecting never creates or upgrades a database: opening a name that does not exist is
 * aborted. Connections it opens close themselves on `versionchange`, so they do not block the
 * page's own upgrades. Listing databases needs `indexedDB.databases()`; where it is missing,
 * `IndexedDB.requestDatabaseNames` reports `unsupported: true`.
 *
 * @see {@link resourcesDomains}
 */
export const indexedDbDomain = defineDomain(({ target, store }) => {
  const factory = (): IDBFactory => {
    const idb = target.indexedDB
    if (!idb) throw new Error('IndexedDB is not available on this page')
    return idb
  }

  const open = (name: string) =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(name)
      let missing = false
      request.onupgradeneeded = () => {
        missing = true
        request.transaction?.abort()
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        resolve(db)
      }
      request.onerror = () =>
        reject(missing ? new Error(`Database "${name}" does not exist`) : request.error)
    })

  const withDatabase = async <T>(name: string, run: (db: IDBDatabase) => Promise<T> | T) => {
    const db = await open(name)
    try {
      return await run(db)
    } finally {
      db.close()
    }
  }

  const serializeValue = (value: unknown) =>
    serialize(value, store, { group: INDEXED_DB_OBJECT_GROUP, preview: true })

  const keyOf = (remote: RemoteObject): IDBValidKey => {
    if (remote.objectId && store.has(remote.objectId))
      return store.get(remote.objectId) as IDBValidKey
    return remote.value as IDBValidKey
  }

  const readPage = (source: IDBObjectStore | IDBIndex, skipCount: number, pageSize: number) =>
    new Promise<{ entries: DataEntry[]; hasMore: boolean }>((resolve, reject) => {
      const entries: DataEntry[] = []
      let skipped = skipCount <= 0
      const request = source.openCursor()

      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return resolve({ entries, hasMore: false })
        if (!skipped) {
          skipped = true
          return cursor.advance(skipCount)
        }
        if (entries.length >= pageSize) return resolve({ entries, hasMore: true })

        entries.push({
          key: serializeValue(cursor.key),
          primaryKey: serializeValue(cursor.primaryKey),
          value: serializeValue((cursor as IDBCursorWithValue).value),
        })
        cursor.continue()
      }
      request.onerror = () => reject(request.error)
    })

  return {
    names: ['IndexedDB'],
    dispose: () => store.releaseGroup(INDEXED_DB_OBJECT_GROUP),
    handlers: {
      'IndexedDB.requestDatabaseNames': async () => {
        const idb = factory()
        if (typeof idb.databases !== 'function') return { databaseNames: [], unsupported: true }
        const databases = await idb.databases()
        const databaseNames = databases
          .map((database) => database.name)
          .filter((name): name is string => typeof name === 'string')
          .sort()
        return { databaseNames }
      },

      'IndexedDB.requestDatabase': ({ databaseName }) =>
        withDatabase(databaseName, (db) => {
          const names = Array.from(db.objectStoreNames)
          const databaseWithObjectStores: DatabaseWithObjectStores = {
            name: db.name,
            version: db.version,
            objectStores: [],
          }
          if (!names.length) return { databaseWithObjectStores }

          const transaction = db.transaction(names, 'readonly')
          databaseWithObjectStores.objectStores = names.map((name) => {
            const objectStore = transaction.objectStore(name)
            return {
              name,
              keyPath: plainKeyPath(objectStore.keyPath),
              autoIncrement: objectStore.autoIncrement,
              indexes: Array.from(objectStore.indexNames).map((indexName) => {
                const index = objectStore.index(indexName)
                return {
                  name: indexName,
                  keyPath: plainKeyPath(index.keyPath) ?? '',
                  unique: index.unique,
                  multiEntry: index.multiEntry,
                }
              }),
            }
          })
          return { databaseWithObjectStores }
        }),

      'IndexedDB.requestData': ({
        databaseName,
        objectStoreName,
        indexName,
        skipCount,
        pageSize,
      }) =>
        withDatabase(databaseName, async (db) => {
          store.releaseGroup(INDEXED_DB_OBJECT_GROUP)
          const objectStore = db
            .transaction(objectStoreName, 'readonly')
            .objectStore(objectStoreName)
          const source = indexName ? objectStore.index(indexName) : objectStore
          const totalCount = await done(source.count())
          const page = await readPage(source, skipCount, Math.max(1, pageSize))
          return { objectStoreDataEntries: page.entries, hasMore: page.hasMore, totalCount }
        }),

      'IndexedDB.deleteObjectStoreEntry': ({ databaseName, objectStoreName, primaryKey }) =>
        withDatabase(databaseName, async (db) => {
          const transaction = db.transaction(objectStoreName, 'readwrite')
          transaction.objectStore(objectStoreName).delete(keyOf(primaryKey))
          await finished(transaction)
          return {}
        }),

      'IndexedDB.clearObjectStore': ({ databaseName, objectStoreName }) =>
        withDatabase(databaseName, async (db) => {
          const transaction = db.transaction(objectStoreName, 'readwrite')
          transaction.objectStore(objectStoreName).clear()
          await finished(transaction)
          return {}
        }),

      'IndexedDB.deleteDatabase': ({ databaseName }) =>
        new Promise<{ blocked?: boolean }>((resolve, reject) => {
          const request = factory().deleteDatabase(databaseName)
          request.onblocked = () => resolve({ blocked: true })
          request.onsuccess = () => resolve({})
          request.onerror = () => reject(request.error)
        }),
    },
  }
})
