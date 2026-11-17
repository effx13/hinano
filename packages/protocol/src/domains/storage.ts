import type { RemoteObject } from '../runtime'

export interface StorageId {
  isLocalStorage: boolean
}

export type StorageItem = [key: string, value: string]

export interface ObjectStoreIndex {
  name: string
  keyPath: string | string[]
  unique: boolean
  multiEntry: boolean
}

export interface DatabaseWithObjectStores {
  name: string
  version: number
  objectStores: Array<{
    name: string
    keyPath: string | string[] | null
    autoIncrement: boolean
    indexes: ObjectStoreIndex[]
  }>
}

export interface DataEntry {
  key: RemoteObject
  primaryKey: RemoteObject
  value: RemoteObject
}

export interface CacheEntry {
  requestURL: string
  requestMethod: string
  responseStatus: number
  responseType: string
  contentType?: string
  contentLength?: number
}

/** A cookie as page scripts see it. `document.cookie` exposes only names and values. */
export interface PageCookie {
  name: string
  value: string
}

export interface SetPageCookie {
  name: string
  value: string
  path?: string
  domain?: string
  /** Lifetime in seconds. Leave it out for a session cookie. */
  maxAge?: number
  sameSite?: 'Strict' | 'Lax' | 'None'
  secure?: boolean
}

export interface ServiceWorkerRegistrationInfo {
  scope: string
  scriptURL: string
  state: string
  updateViaCache: string
}

/** Object group that holds the remote objects returned by `IndexedDB.requestData`. */
export const INDEXED_DB_OBJECT_GROUP = 'indexeddb'

declare module '../messages' {
  interface ProtocolMethods {
    'DOMStorage.enable': { params: Record<string, never>; result: Record<string, never> }
    'DOMStorage.disable': { params: Record<string, never>; result: Record<string, never> }
    'DOMStorage.getDOMStorageItems': {
      params: { storageId: StorageId }
      result: { entries: StorageItem[] }
    }
    'DOMStorage.setDOMStorageItem': {
      params: { storageId: StorageId; key: string; value: string }
      result: Record<string, never>
    }
    'DOMStorage.removeDOMStorageItem': {
      params: { storageId: StorageId; key: string }
      result: Record<string, never>
    }
    'DOMStorage.clear': { params: { storageId: StorageId }; result: Record<string, never> }
    'IndexedDB.requestDatabaseNames': {
      params: Record<string, never>
      /** `unsupported` is set when the browser cannot list databases (`indexedDB.databases`). */
      result: { databaseNames: string[]; unsupported?: boolean }
    }
    'IndexedDB.requestDatabase': {
      params: { databaseName: string }
      result: { databaseWithObjectStores: DatabaseWithObjectStores }
    }
    'IndexedDB.requestData': {
      params: {
        databaseName: string
        objectStoreName: string
        indexName?: string
        skipCount: number
        pageSize: number
      }
      result: { objectStoreDataEntries: DataEntry[]; hasMore: boolean; totalCount: number }
    }
    'IndexedDB.deleteObjectStoreEntry': {
      params: { databaseName: string; objectStoreName: string; primaryKey: RemoteObject }
      result: Record<string, never>
    }
    'IndexedDB.clearObjectStore': {
      params: { databaseName: string; objectStoreName: string }
      result: Record<string, never>
    }
    'IndexedDB.deleteDatabase': {
      params: { databaseName: string }
      /** `blocked` means another connection is open; the database is deleted once it closes. */
      result: { blocked?: boolean }
    }
    'CacheStorage.requestCacheNames': {
      params: Record<string, never>
      result: { caches: string[]; unsupported?: boolean }
    }
    'CacheStorage.requestEntries': {
      params: { cacheName: string; skipCount: number; pageSize: number }
      result: { cacheDataEntries: CacheEntry[]; returnCount: number }
    }
    'CacheStorage.deleteEntry': {
      params: { cacheName: string; request: string }
      result: Record<string, never>
    }
    'CacheStorage.deleteCache': { params: { cacheName: string }; result: Record<string, never> }
    'Storage.getUsageAndQuota': {
      params: Record<string, never>
      result: { usage: number; quota: number; persisted?: boolean; unsupported?: boolean }
    }
    'Storage.getServiceWorkers': {
      params: Record<string, never>
      result: { registrations: ServiceWorkerRegistrationInfo[]; unsupported?: boolean }
    }
    'Storage.unregisterServiceWorker': {
      params: { scope: string }
      result: { success: boolean }
    }
    'Storage.getCookies': { params: Record<string, never>; result: { cookies: PageCookie[] } }
    'Storage.setCookie': {
      params: SetPageCookie
      /** `success` is false when the browser ignored the cookie, such as `Secure` over http. */
      result: { success: boolean }
    }
    'Storage.deleteCookie': {
      params: { name: string; path?: string; domain?: string }
      /** `deleted` is false when a cookie with that name is still visible afterwards. */
      result: { deleted: boolean }
    }
  }

  interface ProtocolEvents {
    'DOMStorage.domStorageItemAdded': { storageId: StorageId; key: string; newValue: string }
    'DOMStorage.domStorageItemRemoved': { storageId: StorageId; key: string }
    'DOMStorage.domStorageItemUpdated': {
      storageId: StorageId
      key: string
      oldValue: string
      newValue: string
    }
    'DOMStorage.domStorageItemsCleared': { storageId: StorageId }
  }
}
