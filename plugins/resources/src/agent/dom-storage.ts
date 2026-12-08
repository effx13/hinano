import { defineDomain } from '@hinano/agent'
import { patchMethod } from '@hinano/plugin-kit'
import type { StorageId, StorageItem } from '@hinano/protocol'

function safely(report: () => void) {
  try {
    report()
  } catch {}
}

type StorageMethods = Pick<Storage, 'setItem' | 'removeItem' | 'clear'>

/**
 * Page-side `DOMStorage` protocol domain for `localStorage` and `sessionStorage`: reads all
 * items and sets, removes or clears them.
 *
 * While a client has the domain enabled, it wraps `Storage.prototype.setItem`, `removeItem` and
 * `clear` and listens for `storage` events, so writes from the page and from other tabs are
 * reported as `DOMStorage.domStorageItemAdded`, `Updated`, `Removed` and `ItemsCleared` events.
 * The original methods are restored when the last client disables it.
 *
 * @remarks
 * Direct property writes such as `localStorage.foo = '1'` bypass `setItem` and are not reported
 * until the next refresh.
 *
 * @see {@link resourcesDomains}
 */
export const domStorageDomain = defineDomain(({ target, emit }) => {
  let restore: Array<() => void> = []
  let clients = 0

  const areaOf = (storage: unknown): StorageId | undefined => {
    try {
      if (storage === target.localStorage) return { isLocalStorage: true }
    } catch {}
    try {
      if (storage === target.sessionStorage) return { isLocalStorage: false }
    } catch {}
    return undefined
  }

  const storageOf = (id: StorageId): Storage =>
    id.isLocalStorage ? target.localStorage : target.sessionStorage

  const notify = (
    storageId: StorageId,
    key: string | null,
    oldValue: string | null,
    newValue: string | null,
  ) => {
    if (key === null) emit('DOMStorage.domStorageItemsCleared', { storageId })
    else if (newValue === null) {
      if (oldValue !== null) emit('DOMStorage.domStorageItemRemoved', { storageId, key })
    } else if (oldValue === null)
      emit('DOMStorage.domStorageItemAdded', { storageId, key, newValue })
    else if (oldValue !== newValue) {
      emit('DOMStorage.domStorageItemUpdated', { storageId, key, oldValue, newValue })
    }
  }

  const onStorage = (event: StorageEvent) => {
    const id = areaOf(event.storageArea)
    if (id) safely(() => notify(id, event.key, event.oldValue, event.newValue))
  }

  const patch = () => {
    const proto = target.Storage?.prototype as StorageMethods | undefined
    if (proto) {
      restore = [
        patchMethod(
          proto,
          'setItem',
          (original) =>
            function setItem(this: Storage, key: string, value: string) {
              const id = areaOf(this)
              const name = String(key)
              const oldValue = id ? this.getItem(name) : null
              original.call(this, key, value)
              if (id) safely(() => notify(id, name, oldValue, this.getItem(name)))
            },
        ),
        patchMethod(
          proto,
          'removeItem',
          (original) =>
            function removeItem(this: Storage, key: string) {
              const id = areaOf(this)
              const name = String(key)
              const oldValue = id ? this.getItem(name) : null
              original.call(this, key)
              if (id) safely(() => notify(id, name, oldValue, null))
            },
        ),
        patchMethod(
          proto,
          'clear',
          (original) =>
            function clear(this: Storage) {
              const id = areaOf(this)
              const hadItems = !!id && this.length > 0
              original.call(this)
              if (id && hadItems) safely(() => notify(id, null, null, null))
            },
        ),
      ]
    }

    target.addEventListener?.('storage', onStorage)
  }

  const unpatch = () => {
    restore.splice(0).forEach((undo) => undo())
    target.removeEventListener?.('storage', onStorage)
  }

  return {
    names: ['DOMStorage'],
    onEnable() {
      if (clients++ === 0) patch()
    },
    onDisable() {
      if (--clients === 0) unpatch()
    },
    dispose() {
      clients = 0
      unpatch()
    },
    handlers: {
      'DOMStorage.getDOMStorageItems': ({ storageId }) => {
        const storage = storageOf(storageId)
        const entries: StorageItem[] = []
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index)
          if (key !== null) entries.push([key, storage.getItem(key) ?? ''])
        }
        return { entries }
      },
      'DOMStorage.setDOMStorageItem': ({ storageId, key, value }) => {
        storageOf(storageId).setItem(key, value)
        return {}
      },
      'DOMStorage.removeDOMStorageItem': ({ storageId, key }) => {
        storageOf(storageId).removeItem(key)
        return {}
      },
      'DOMStorage.clear': ({ storageId }) => {
        storageOf(storageId).clear()
        return {}
      },
    },
  }
})
