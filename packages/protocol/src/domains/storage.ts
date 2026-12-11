import type { RemoteObject } from '../runtime'

/** Selects `localStorage` (`isLocalStorage: true`) or `sessionStorage` (`false`) of the page's origin. */
export interface StorageId {
  isLocalStorage: boolean
}

/** One Web Storage entry. */
export type StorageItem = [key: string, value: string]

/** An index of an IndexedDB object store. */
export interface ObjectStoreIndex {
  name: string
  /** Key path of the index, or a list for compound indexes. */
  keyPath: string | string[]
  unique: boolean
  multiEntry: boolean
}

/** Schema of an IndexedDB database, returned by `IndexedDB.requestDatabase`. */
export interface DatabaseWithObjectStores {
  name: string
  /** The database's current version number. */
  version: number
  /**
   * Object stores with their key path (`null` for out-of-line keys), whether keys are
   * generated, and their indexes.
   */
  objectStores: Array<{
    name: string
    keyPath: string | string[] | null
    autoIncrement: boolean
    indexes: ObjectStoreIndex[]
  }>
}

/**
 * One IndexedDB record. All three values are serialized with previews in the
 * {@link INDEXED_DB_OBJECT_GROUP} object group.
 */
export interface DataEntry {
  /** Cursor key: the index key when reading through an index, otherwise the primary key. */
  key: RemoteObject
  /** The record's primary key. Pass it back to `IndexedDB.deleteObjectStoreEntry`. */
  primaryKey: RemoteObject
  /** The stored value. */
  value: RemoteObject
}

/** One request/response pair in a Cache Storage cache. */
export interface CacheEntry {
  /** URL of the cached request. Also the key for `CacheStorage.deleteEntry`. */
  requestURL: string
  /** HTTP method of the cached request. */
  requestMethod: string
  /** HTTP status of the cached response, `0` for opaque responses. */
  responseStatus: number
  /** `Response.type`, such as `'basic'`, `'cors'` or `'opaque'`. */
  responseType: string
  /** The response's `content-type` header. */
  contentType?: string
  /** The response's `content-length` header in bytes, when present and positive. */
  contentLength?: number
}

/** A cookie as page scripts see it. `document.cookie` exposes only names and values. */
export interface PageCookie {
  /** Cookie name. `''` for a nameless cookie. */
  name: string
  /** Raw value, not URI-decoded. */
  value: string
}

/** Parameters of `Storage.setCookie`. */
export interface SetPageCookie {
  /** Cookie name. It cannot contain whitespace, `;`, `,` or `=`. */
  name: string
  /** Value. Surrounding whitespace is trimmed; `;` and control characters that would end the cookie are percent-encoded. */
  value: string
  /**
   * Cookie path.
   * @default '/'
   */
  path?: string
  /** Cookie domain. Without it, the cookie is host-only. */
  domain?: string
  /** Lifetime in seconds. Leave it out for a session cookie. */
  maxAge?: number
  /** `SameSite` attribute. `'None'` implies `secure`. */
  sameSite?: 'Strict' | 'Lax' | 'None'
  /** Adds the `Secure` attribute. The browser ignores secure cookies set over plain http. */
  secure?: boolean
}

/** A service worker registration of the page's origin. */
export interface ServiceWorkerRegistrationInfo {
  /** Registration scope URL. Pass it to `Storage.unregisterServiceWorker`. */
  scope: string
  /** Script URL of the active, waiting or installing worker, in that order. `''` when there is none. */
  scriptURL: string
  /** That worker's state, such as `'activated'`, or `'none'`. */
  state: string
  /** The registration's `updateViaCache` setting: `'imports'`, `'all'` or `'none'`. */
  updateViaCache: string
}

/**
 * Object group that holds the remote objects returned by `IndexedDB.requestData`.
 *
 * @remarks
 * The agent releases this group at the start of every `IndexedDB.requestData` call, so
 * object ids from the previous page of data stop working once the next page is requested.
 */
export const INDEXED_DB_OBJECT_GROUP = 'indexeddb'

declare module '../messages' {
  interface ProtocolMethods {
    /**
     * Starts `DOMStorage.*` events for this client. Writes by the page (through `Storage`
     * methods) and by other tabs (the `storage` event) are reported. Direct property
     * assignment such as `localStorage.foo = '1'` is not seen.
     */
    'DOMStorage.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Stops `DOMStorage.*` events for this client. */
    'DOMStorage.disable': { params: Record<string, never>; result: Record<string, never> }
    /** Every entry of `localStorage` or `sessionStorage`, in storage order. */
    'DOMStorage.getDOMStorageItems': {
      params: { storageId: StorageId }
      result: { entries: StorageItem[] }
    }
    /** Calls `setItem`. Throws the browser's error when the quota is exceeded. */
    'DOMStorage.setDOMStorageItem': {
      params: { storageId: StorageId; key: string; value: string }
      result: Record<string, never>
    }
    /** Calls `removeItem`. */
    'DOMStorage.removeDOMStorageItem': {
      params: { storageId: StorageId; key: string }
      result: Record<string, never>
    }
    /** Calls `clear`. */
    'DOMStorage.clear': { params: { storageId: StorageId }; result: Record<string, never> }
    /** Names of the origin's IndexedDB databases, sorted. */
    'IndexedDB.requestDatabaseNames': {
      params: Record<string, never>
      /** `unsupported` is set when the browser cannot list databases (`indexedDB.databases`). */
      result: { databaseNames: string[]; unsupported?: boolean }
    }
    /** Schema of one database. Fails instead of creating the database when it does not exist. */
    'IndexedDB.requestDatabase': {
      params: { databaseName: string }
      result: { databaseWithObjectStores: DatabaseWithObjectStores }
    }
    /**
     * Reads one page of records from an object store, or from one of its indexes when
     * `indexName` is set. `skipCount` records are skipped first; `pageSize` is at least 1.
     * `totalCount` is the number of records in the store or index.
     *
     * @remarks Releases {@link INDEXED_DB_OBJECT_GROUP} before reading.
     */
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
    /**
     * Deletes a record by primary key. A `primaryKey` with a still-valid `objectId` uses the
     * original key object; otherwise its `value` is used.
     */
    'IndexedDB.deleteObjectStoreEntry': {
      params: { databaseName: string; objectStoreName: string; primaryKey: RemoteObject }
      result: Record<string, never>
    }
    /** Deletes every record in an object store. */
    'IndexedDB.clearObjectStore': {
      params: { databaseName: string; objectStoreName: string }
      result: Record<string, never>
    }
    /** Deletes a database. */
    'IndexedDB.deleteDatabase': {
      params: { databaseName: string }
      /** `blocked` means another connection is open; the database is deleted once it closes. */
      result: { blocked?: boolean }
    }
    /** Names of the origin's Cache Storage caches, sorted. `unsupported` is set when `caches` is unavailable (for example on insecure origins). */
    'CacheStorage.requestCacheNames': {
      params: Record<string, never>
      result: { caches: string[]; unsupported?: boolean }
    }
    /**
     * Reads `pageSize` entries of a cache after skipping `skipCount`. Despite its CDP name,
     * `returnCount` is the total number of entries in the cache, not the page length.
     * Fails when the cache does not exist.
     */
    'CacheStorage.requestEntries': {
      params: { cacheName: string; skipCount: number; pageSize: number }
      result: { cacheDataEntries: CacheEntry[]; returnCount: number }
    }
    /** Deletes the entry whose request URL is `request`. */
    'CacheStorage.deleteEntry': {
      params: { cacheName: string; request: string }
      result: Record<string, never>
    }
    /** Deletes a whole cache. */
    'CacheStorage.deleteCache': { params: { cacheName: string }; result: Record<string, never> }
    /**
     * Origin storage estimate from `navigator.storage.estimate()`, in bytes. `persisted` tells
     * whether storage is persistent; `unsupported` is set (with zeros) when the API is missing.
     */
    'Storage.getUsageAndQuota': {
      params: Record<string, never>
      result: { usage: number; quota: number; persisted?: boolean; unsupported?: boolean }
    }
    /** Service worker registrations of the origin. `unsupported` is set when the API is missing. */
    'Storage.getServiceWorkers': {
      params: Record<string, never>
      result: { registrations: ServiceWorkerRegistrationInfo[]; unsupported?: boolean }
    }
    /** Unregisters the registration with this scope. `success` is `false` when none matches. */
    'Storage.unregisterServiceWorker': {
      params: { scope: string }
      result: { success: boolean }
    }
    /** Cookies visible to page scripts (`document.cookie`), with raw values. `HttpOnly` cookies are not visible. */
    'Storage.getCookies': { params: Record<string, never>; result: { cookies: PageCookie[] } }
    /**
     * Writes a cookie through `document.cookie`. Fails for invalid names.
     *
     * @see {@link SetPageCookie}
     */
    'Storage.setCookie': {
      params: SetPageCookie
      /**
       * `success` is false when the browser ignored the cookie, such as `Secure` over http.
       * It is `true` without checking when the cookie cannot be read back from this page
       * (a path that does not cover it, or a `maxAge` of 0 or less).
       */
      result: { success: boolean }
    }
    /**
     * Expires a cookie. Without `path` or `domain`, every path and domain that could apply
     * to the current page is tried, so the cookie goes away however it was set.
     */
    'Storage.deleteCookie': {
      params: { name: string; path?: string; domain?: string }
      /**
       * `deleted` is true when no cookie with that name is visible afterwards, or fewer than
       * before (another cookie with the same name but a different path or domain may remain).
       */
      result: { deleted: boolean }
    }
  }

  interface ProtocolEvents {
    /** A key was added. */
    'DOMStorage.domStorageItemAdded': { storageId: StorageId; key: string; newValue: string }
    /** A key was removed. */
    'DOMStorage.domStorageItemRemoved': { storageId: StorageId; key: string }
    /** A key's value changed. Writing the same value again sends nothing. */
    'DOMStorage.domStorageItemUpdated': {
      storageId: StorageId
      key: string
      oldValue: string
      newValue: string
    }
    /** The storage area was cleared. */
    'DOMStorage.domStorageItemsCleared': { storageId: StorageId }
  }
}
