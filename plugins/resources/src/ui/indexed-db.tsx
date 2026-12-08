import { INDEXED_DB_OBJECT_GROUP } from '@hinano/protocol'
import type { DatabaseWithObjectStores, DataEntry, Session } from '@hinano/protocol'
import { ChevronRightIcon, RefreshIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ObjectTree, Value } from '@hinano/ui/remote-object'
import { ToolbarButton, ToolbarSelect } from '@hinano/ui/toolbar'
import {
  batch,
  createEffect,
  createSignal,
  For,
  Match,
  on,
  onCleanup,
  Show,
  Switch,
} from 'solid-js'
import { ConfirmButton, Crumbs, errorMessage, Notice, Pager } from './common'

const PAGE_SIZE = 50

type ObjectStoreInfo = DatabaseWithObjectStores['objectStores'][number]

function keyPathText(keyPath: string | string[] | null): string {
  if (keyPath === null) return 'out-of-line keys'
  return Array.isArray(keyPath) ? `[${keyPath.join(', ')}]` : keyPath || '(empty)'
}

function DatabaseList(props: { session: Session; onOpen: (name: string) => void }) {
  const [names, setNames] = createSignal<string[]>([])
  const [unsupported, setUnsupported] = createSignal(false)
  const [manual, setManual] = createSignal('')
  const [error, setError] = createSignal('')

  const load = async () => {
    try {
      const result = await props.session.send('IndexedDB.requestDatabaseNames', {})
      setNames(result.databaseNames)
      setUnsupported(!!result.unsupported)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  load()

  return (
    <>
      <Crumbs trail={['IndexedDB']}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
      </Crumbs>
      <Notice text={error()} />
      <div class="rs-scroll">
        <Show when={unsupported()}>
          <form
            class="rs-manual"
            onSubmit={(event) => {
              event.preventDefault()
              if (manual()) props.onOpen(manual())
            }}
          >
            <p class="rs-hint">This browser cannot list databases. Open one by name:</p>
            <input
              class="rs-input"
              value={manual()}
              placeholder="Database name"
              autocapitalize="off"
              spellcheck={false}
              onInput={(event) => setManual(event.currentTarget.value)}
            />
            <button type="submit" class="button">
              Open
            </button>
          </form>
        </Show>
        <Show when={names().length || unsupported()} fallback={<EmptyState title="No databases" />}>
          <For each={names()}>
            {(name) => (
              <button type="button" class="rs-row" onClick={() => props.onOpen(name)}>
                <span class="rs-row-main">{name}</span>
                <ChevronRightIcon />
              </button>
            )}
          </For>
        </Show>
      </div>
    </>
  )
}

function DatabaseView(props: {
  session: Session
  name: string
  onBack: () => void
  onOpen: (store: ObjectStoreInfo) => void
}) {
  const [database, setDatabase] = createSignal<DatabaseWithObjectStores>()
  const [error, setError] = createSignal('')
  const [notice, setNotice] = createSignal('')

  const load = async () => {
    try {
      const result = await props.session.send('IndexedDB.requestDatabase', {
        databaseName: props.name,
      })
      setDatabase(result.databaseWithObjectStores)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  load()

  const remove = async () => {
    try {
      const { blocked } = await props.session.send('IndexedDB.deleteDatabase', {
        databaseName: props.name,
      })
      if (blocked)
        setNotice('The page still has this database open. It is deleted once the page closes it.')
      else props.onBack()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  return (
    <>
      <Crumbs trail={['IndexedDB', props.name]} onBack={props.onBack}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
        <ConfirmButton label="Delete database" confirm="Delete?" onConfirm={remove} />
      </Crumbs>
      <Notice text={error()} />
      <Notice kind="info" text={notice()} />
      <div class="rs-scroll">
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
                          {store.indexes.length ? ` · ${store.indexes.length} indexes` : ''}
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
      </div>
    </>
  )
}

function StoreView(props: {
  session: Session
  database: string
  store: ObjectStoreInfo
  onBack: () => void
}) {
  const [index, setIndex] = createSignal('')
  const [skip, setSkip] = createSignal(0)
  const [entries, setEntries] = createSignal<DataEntry[]>([])
  const [total, setTotal] = createSignal(0)
  const [error, setError] = createSignal('')
  const [loading, setLoading] = createSignal(false)

  const indexOptions = () => [
    { value: '', label: 'Primary key' },
    ...props.store.indexes.map((item) => ({ value: item.name, label: `Index: ${item.name}` })),
  ]

  let request = 0

  const load = async () => {
    const current = ++request
    setLoading(true)
    try {
      const result = await props.session.send('IndexedDB.requestData', {
        databaseName: props.database,
        objectStoreName: props.store.name,
        indexName: index() || undefined,
        skipCount: skip(),
        pageSize: PAGE_SIZE,
      })
      if (current !== request) return
      setEntries(result.objectStoreDataEntries)
      setTotal(result.totalCount)
      setError('')
    } catch (reason) {
      if (current === request) setError(errorMessage(reason))
    } finally {
      if (current === request) setLoading(false)
    }
  }

  createEffect(on([index, skip], load))

  const act = async (run: () => Promise<unknown>) => {
    try {
      await run()
      await load()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  const clear = () =>
    act(() =>
      props.session.send('IndexedDB.clearObjectStore', {
        databaseName: props.database,
        objectStoreName: props.store.name,
      }),
    )

  const removeEntry = (entry: DataEntry) =>
    act(() =>
      props.session.send('IndexedDB.deleteObjectStoreEntry', {
        databaseName: props.database,
        objectStoreName: props.store.name,
        primaryKey: entry.primaryKey,
      }),
    )

  return (
    <>
      <Crumbs trail={[props.database, props.store.name]} onBack={props.onBack}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
        <ConfirmButton label="Clear" confirm="Clear store?" onConfirm={clear} />
      </Crumbs>
      <div class="toolbar rs-subbar">
        <Show when={props.store.indexes.length}>
          <ToolbarSelect
            label="Index"
            value={index()}
            options={indexOptions()}
            onChange={(value) =>
              batch(() => {
                setSkip(0)
                setIndex(value)
              })
            }
          />
        </Show>
        <span class="toolbar-spacer" />
        <Pager
          skip={skip()}
          size={PAGE_SIZE}
          shown={entries().length}
          total={total()}
          onChange={setSkip}
        />
      </div>
      <Notice text={error()} />
      <div class="rs-scroll" classList={{ 'rs-loading': loading() }}>
        <Show when={entries().length} fallback={<EmptyState title="No entries" />}>
          <For each={entries()}>
            {(entry, position) => (
              <div class="rs-entry">
                <div class="rs-entry-head">
                  <span class="rs-entry-index">{skip() + position() + 1}</span>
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
                  <Switch fallback={<Value value={entry.value} quoted />}>
                    <Match when={entry.value.objectId}>
                      <ObjectTree value={entry.value} />
                    </Match>
                  </Switch>
                </div>
              </div>
            )}
          </For>
        </Show>
      </div>
    </>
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
      <Switch>
        <Match when={database() && store()}>
          <StoreView
            session={props.session}
            database={database()!}
            store={store()!}
            onBack={() => setStore(undefined)}
          />
        </Match>
        <Match when={database()}>
          <DatabaseView
            session={props.session}
            name={database()!}
            onBack={() => setDatabase(undefined)}
            onOpen={setStore}
          />
        </Match>
        <Match when={true}>
          <DatabaseList session={props.session} onOpen={setDatabase} />
        </Match>
      </Switch>
    </div>
  )
}
