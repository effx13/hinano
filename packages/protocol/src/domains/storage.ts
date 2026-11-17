import type { RemoteObject } from '../runtime'

export interface StorageId {
  isLocalStorage: boolean
}

export type StorageItem = [key: string, value: string]

export interface DatabaseWithObjectStores {
  name: string
  version: number
  objectStores: Array<{
    name: string
    keyPath: string | string[] | null
    autoIncrement: boolean
    indexes: Array<{
      name: string
      keyPath: string | string[]
      unique: boolean
      multiEntry: boolean
    }>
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
}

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
      result: { databaseNames: string[] }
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
      result: { objectStoreDataEntries: DataEntry[]; hasMore: boolean }
    }
    'IndexedDB.clearObjectStore': {
      params: { databaseName: string; objectStoreName: string }
      result: Record<string, never>
    }
    'IndexedDB.deleteDatabase': { params: { databaseName: string }; result: Record<string, never> }
    'CacheStorage.requestCacheNames': {
      params: Record<string, never>
      result: { caches: string[] }
    }
    'CacheStorage.requestEntries': {
      params: { cacheName: string; skipCount: number; pageSize: number }
      result: { cacheDataEntries: CacheEntry[]; returnCount: number }
    }
    'CacheStorage.deleteCache': { params: { cacheName: string }; result: Record<string, never> }
    'Storage.getUsageAndQuota': {
      params: Record<string, never>
      result: { usage: number; quota: number }
    }
    'Storage.getServiceWorkers': {
      params: Record<string, never>
      result: { registrations: Array<{ scope: string; state: string; scriptURL: string }> }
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
