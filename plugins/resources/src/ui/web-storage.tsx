import type { ProtocolEvents, Session } from '@hinano/protocol'
import { createSignal, onCleanup } from 'solid-js'
import { createTask, Notice } from './common'
import { EntriesView } from './entries'
import type { Entry } from './entries'

type StorageEvents = Pick<
  ProtocolEvents,
  | 'DOMStorage.domStorageItemAdded'
  | 'DOMStorage.domStorageItemUpdated'
  | 'DOMStorage.domStorageItemRemoved'
  | 'DOMStorage.domStorageItemsCleared'
>

export type WebStorageModel = ReturnType<typeof createWebStorage>

/** Live list of one storage area, kept in sync by `DOMStorage` events. */
export function createWebStorage(session: Session, isLocalStorage: boolean) {
  const storageId = { isLocalStorage }
  const [entries, setEntries] = createSignal<Entry[]>([])
  const [error, run] = createTask()

  const follow = <K extends keyof StorageEvents>(
    name: K,
    apply: (event: StorageEvents[K]) => void,
  ) =>
    onCleanup(
      session.on(name, (event: StorageEvents[K]) => {
        if (event.storageId.isLocalStorage === isLocalStorage) apply(event)
      }),
    )
  const without = (key: string) => entries().filter((entry) => entry.key !== key)
  const put = ({ key, newValue }: { key: string; newValue: string }) =>
    setEntries([...without(key), { key, value: newValue }])

  follow('DOMStorage.domStorageItemAdded', put)
  follow('DOMStorage.domStorageItemUpdated', put)
  follow('DOMStorage.domStorageItemRemoved', ({ key }) => setEntries(without(key)))
  follow('DOMStorage.domStorageItemsCleared', () => setEntries([]))

  const load = () =>
    run(async () => {
      const result = await session.send('DOMStorage.getDOMStorageItems', { storageId })
      setEntries(result.entries.map(([key, value]) => ({ key, value })))
    })

  const remove = async ({ key }: Entry) => {
    await session.send('DOMStorage.removeDOMStorageItem', { storageId, key })
  }

  return {
    entries,
    error,
    load,
    remove,
    async save(entry: Entry, previous: Entry | undefined) {
      const { key, value } = entry
      await session.send('DOMStorage.setDOMStorageItem', { storageId, key, value })
      if (previous && previous.key !== key) await remove(previous)
    },
    async clear(filtered?: readonly Entry[]) {
      if (filtered) await Promise.all(filtered.map(remove))
      else await session.send('DOMStorage.clear', { storageId })
    },
  }
}

/** Local or session storage view. Changes arrive as events, so writes never refetch. */
export function WebStorageView(props: { model: WebStorageModel }) {
  return (
    <EntriesView
      entries={props.model.entries()}
      noun="item"
      keyLabel="Key"
      note={<Notice text={props.model.error()} />}
      onRefresh={props.model.load}
      onSave={props.model.save}
      onDelete={props.model.remove}
      onClear={props.model.clear}
    />
  )
}
