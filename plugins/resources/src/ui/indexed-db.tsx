import { INDEXED_DB_OBJECT_GROUP } from '@hinano/protocol'
import type { DatabaseWithObjectStores, DataEntry, Session } from '@hinano/protocol'
import { ChevronRightIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ObjectTree, Value } from '@hinano/ui/remote-object'
import { ToolbarSelect } from '@hinano/ui/toolbar'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { ConfirmButton, createPages, createTask, NameList, Page } from './common'

type ObjectStoreInfo = DatabaseWithObjectStores['objectStores'][number]

function keyPathText(keyPath: string | string[] | null): string {
  if (keyPath === null) return 'out-of-line keys'
  return Array.isArray(keyPath) ? `[${keyPath.join(', ')}]` : keyPath || '(empty)'
}

function OpenByName(props: { onOpen: (name: string) => void }) {
  const ask = () => {
    const name = prompt('Database name')
    if (name) props.onOpen(name)
  }
  return (
    <EmptyState title="This browser cannot list databases">
      <button type="button" class="button" onClick={ask}>
        Open by name
      </button>
    </EmptyState>
  )
}

function DatabaseView(props: {
  session: Session
  name: string
  onBack: () => void
  onOpen: (store: ObjectStoreInfo) => void
}) {
  const [database, setDatabase] = createSignal<DatabaseWithObjectStores>()
  const [error, run] = createTask()
  const [notice, setNotice] = createSignal('')

  const load = () =>
    run(async () => {
      const result = await props.session.send('IndexedDB.requestDatabase', {
        databaseName: props.name,
      })
      setDatabase(result.databaseWithObjectStores)
    })
  load()

  const remove = () =>
    run(async () => {
      const { blocked } = await props.session.send('IndexedDB.deleteDatabase', {
        databaseName: props.name,
      })
      if (blocked)
        setNotice('The page still has this database open. It is deleted once the page closes it.')
      else props.onBack()
    })

  return (
    <Page
      trail={['IndexedDB', props.name]}
      onBack={props.onBack}
      onRefresh={load}
      actions={<ConfirmButton label="Delete database" confirm="Delete?" onConfirm={remove} />}
      error={error()}
      notice={notice()}
    >
      <Show when={database()}>
        {(db) => (
          <>
            <div class="rs-meta">Version {db().version}</div>
            <Show
              when={db().objectStores.length}
              fallback={<EmptyState title="No object stores" />}
            >
              <For each={db().objectStores}>
                {(store) => (
                  <button type="button" class="rs-row" onClick={() => props.onOpen(store)}>
                    <span class="rs-row-main">
                      <span>{store.name}</span>
                      <span class="rs-row-sub">
                        key: {keyPathText(store.keyPath)}
                        {store.autoIncrement ? ' · auto increment' : ''}
                        {store.indexes.length
                          ? ` · ${store.indexes.length} ${store.indexes.length === 1 ? 'index' : 'indexes'}`
                          : ''}
                      </span>
                    </span>
                    <ChevronRightIcon />
                  </button>
                )}
              </For>
            </Show>
          </>
        )}
      </Show>
    </Page>
  )
}

function StoreView(props: {
  session: Session
  database: string
  store: ObjectStoreInfo
  onBack: () => void
}) {
  const [index, setIndex] = createSignal('')
  const pages = createPages<DataEntry>(async (range) => {
    const result = await props.session.send('IndexedDB.requestData', {
      databaseName: props.database,
      objectStoreName: props.store.name,
      indexName: index() || undefined,
      ...range,
    })
    return { items: result.objectStoreDataEntries, total: result.totalCount }
  })

  const indexOptions = () => [
    { value: '', label: 'Primary key' },
    ...props.store.indexes.map((item) => ({ value: item.name, label: `Index: ${item.name}` })),
  ]

  const clear = () =>
    pages.change(() =>
      props.session.send('IndexedDB.clearObjectStore', {
        databaseName: props.database,
        objectStoreName: props.store.name,
      }),
    )

  const removeEntry = (entry: DataEntry) =>
    pages.change(() =>
      props.session.send('IndexedDB.deleteObjectStoreEntry', {
        databaseName: props.database,
        objectStoreName: props.store.name,
        primaryKey: entry.primaryKey,
      }),
    )

  return (
    <Page
      trail={[props.database, props.store.name]}
      onBack={props.onBack}
      onRefresh={pages.load}
      actions={<ConfirmButton label="Clear" confirm="Clear store?" onConfirm={clear} />}
      toolbar={
        <>
          <Show when={props.store.indexes.length}>
            <ToolbarSelect
              label="Index"
              value={index()}
              options={indexOptions()}
              onChange={(value) => {
                pages.first()
                setIndex(value)
              }}
            />
          </Show>
          <span class="toolbar-spacer" />
          {pages.pager()}
        </>
      }
      error={pages.error()}
    >
      <For each={pages.items()} fallback={<EmptyState title="No entries" />}>
        {(entry, position) => (
          <div class="rs-entry">
            <div class="rs-entry-head">
              <span class="rs-entry-index">{pages.start() + position() + 1}</span>
              <span class="rs-entry-key">
                <Value value={entry.key} quoted />
                <Show when={index()}>
                  <span class="muted"> → </span>
                  <Value value={entry.primaryKey} quoted />
                </Show>
              </span>
              <button
                type="button"
                class="icon-button"
                aria-label="Delete entry"
                onClick={() => removeEntry(entry)}
              >
                <TrashIcon />
              </button>
            </div>
            <div class="rs-entry-value">
              {entry.value.objectId ? (
                <ObjectTree value={entry.value} />
              ) : (
                <Value value={entry.value} quoted />
              )}
            </div>
          </div>
        )}
      </For>
    </Page>
  )
}

/** Breadcrumb browser for databases, object stores and their data. */
export function IndexedDbView(props: { session: Session }) {
  const [database, setDatabase] = createSignal<string>()
  const [store, setStore] = createSignal<ObjectStoreInfo>()

  onCleanup(() => {
    props.session
      .send('Runtime.releaseObjectGroup', { objectGroup: INDEXED_DB_OBJECT_GROUP })
      .catch(() => undefined)
  })

  return (
    <div class="rs-view">
      <Show
        when={database()}
        fallback={
          <NameList
            title="IndexedDB"
            load={async () => {
              const { databaseNames: names, unsupported } = await props.session.send(
                'IndexedDB.requestDatabaseNames',
                {},
              )
              return { names, unsupported }
            }}
            empty="No databases"
            unsupported={<OpenByName onOpen={setDatabase} />}
            onOpen={setDatabase}
          />
        }
      >
        <Show
          when={store()}
          fallback={
            <DatabaseView
              session={props.session}
              name={database()!}
              onBack={() => setDatabase(undefined)}
              onOpen={setStore}
            />
          }
        >
          <StoreView
            session={props.session}
            database={database()!}
            store={store()!}
            onBack={() => setStore(undefined)}
          />
        </Show>
      </Show>
    </div>
  )
}
