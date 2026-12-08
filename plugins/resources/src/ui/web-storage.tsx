import type { Session, StorageId } from '@hinano/protocol'
import type { Accessor } from 'solid-js'
import { createSignal, onCleanup } from 'solid-js'
import { Notice } from './common'
import { EntriesView } from './entries'
import type { Entry } from './entries'

export interface WebStorageModel {
  entries: Accessor<Entry[]>
  error: Accessor<string>
  load(): Promise<void>
}

/** Live list of one storage area, kept in sync by `DOMStorage` events. */
export function createWebStorage(session: Session, isLocalStorage: boolean): WebStorageModel {
  const storageId: StorageId = { isLocalStorage }
  const [entries, setEntries] = createSignal<Entry[]>([])
  const [error, setError] = createSignal('')
  const mine = (id: StorageId) => id.isLocalStorage === isLocalStorage

  const put = (key: string, value: string) =>
    setEntries((list) => {
      const index = list.findIndex((entry) => entry.key === key)
      if (index < 0) return [...list, { key, value }]
      const next = list.slice()
      next[index] = { key, value }
      return next
    })

  const offs = [
    session.on('DOMStorage.domStorageItemAdded', (event) => {
      if (mine(event.storageId)) put(event.key, event.newValue)
    }),
    session.on('DOMStorage.domStorageItemUpdated', (event) => {
      if (mine(event.storageId)) put(event.key, event.newValue)
    }),
    session.on('DOMStorage.domStorageItemRemoved', (event) => {
      if (mine(event.storageId))
        setEntries((list) => list.filter((entry) => entry.key !== event.key))
    }),
    session.on('DOMStorage.domStorageItemsCleared', (event) => {
      if (mine(event.storageId)) setEntries([])
    }),
  ]
  onCleanup(() => offs.forEach((off) => off()))

  const load = async () => {
    try {
      const result = await session.send('DOMStorage.getDOMStorageItems', { storageId })
      setEntries(result.entries.map(([key, value]) => ({ key, value })))
      setError('')
    } catch (reason) {
      setError(String((reason as Error).message ?? reason))
    }
  }

  return { entries, error, load }
}

/** Local or session storage view. Changes arrive as events, so writes never refetch. */
export function WebStorageView(props: {
  session: Session
  model: WebStorageModel
  isLocalStorage: boolean
}) {
  const storageId = () => ({ isLocalStorage: props.isLocalStorage })

  return (
    <EntriesView
      entries={props.model.entries()}
      noun="item"
      keyLabel="Key"
      note={<Notice text={props.model.error()} />}
      onRefresh={props.model.load}
      onSave={async (entry, previousKey) => {
        await props.session.send('DOMStorage.setDOMStorageItem', {
          storageId: storageId(),
          key: entry.key,
          value: entry.value,
        })
        if (previousKey !== undefined && previousKey !== entry.key) {
          await props.session.send('DOMStorage.removeDOMStorageItem', {
            storageId: storageId(),
            key: previousKey,
          })
        }
      }}
      onDelete={async (key) => {
        await props.session.send('DOMStorage.removeDOMStorageItem', { storageId: storageId(), key })
      }}
      onClear={async () => {
        await props.session.send('DOMStorage.clear', { storageId: storageId() })
      }}
    />
  )
}
