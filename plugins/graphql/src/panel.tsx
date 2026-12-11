import { formatDuration } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { ClearIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { CodeView, EmptyState, Tabs } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton, ToolbarDivider } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Index, Match, onCleanup, Show, Switch } from 'solid-js'
import type { ComponentProps } from 'solid-js'
import type { NetworkEntry, NetworkMessage, NetworkService } from '@hinano/plugin-network'
import { createStore } from 'solid-js/store'
import { apolloClients, cacheContents, watchedQueries } from './apollo'
import type { GraphQLOperation, SocketFrame } from './operations'
import { parseRequest, responseErrors, socketOperations } from './operations'

const POLL_MS = 1000

interface Entry {
  key: string
  requestId: string
  url: string
  operations: GraphQLOperation[]
  started: number
  status?: number
  duration?: number
  failed?: string
  responses: unknown[]
  loaded: boolean
  errors: number
}

const frames = new WeakMap<NetworkMessage, SocketFrame>()

function parseFrame(message: NetworkMessage): SocketFrame {
  let frame = frames.get(message)
  if (!frame) {
    frame = { sent: message.kind === 'sent', timestamp: message.timestamp, message: undefined }
    try {
      frame.message = JSON.parse(message.data) as SocketFrame['message']
    } catch {}
    frames.set(message, frame)
  }
  return frame
}

const NO_VARIABLES = {}

// Nested rows collapse when the tree re-reads a value that has not changed.
function StableTree(props: ComponentProps<typeof JsonTree>) {
  const value = createMemo(() => props.value)
  return <JsonTree name={props.name} value={value()} expandDepth={props.expandDepth} />
}

function Result(props: { value: unknown }) {
  return (
    <Show
      when={typeof props.value === 'string'}
      fallback={<JsonTree value={props.value} expandDepth={3} />}
    >
      <CodeView code={props.value as string} wrap />
    </Show>
  )
}

const TYPE_LABEL = { query: 'Q', mutation: 'M', subscription: 'S' } as const

function label(entry: Entry): string {
  return entry.operations
    .map((operation) => operation.name ?? `(anonymous ${operation.type})`)
    .join(' + ')
}

function meta(entry: Entry): string {
  const time = entry.duration === undefined ? '' : ` · ${formatDuration(entry.duration)}`
  if (entry.failed) return `failed${time}`
  if (entry.key === entry.requestId) return `${entry.status ?? '…'}${time}`
  return `${entry.responses.length} msg${time}`
}

function OperationsView(props: { context: PluginContext }) {
  const [network, setNetwork] = createSignal<NetworkService>()
  const [version, setVersion] = createSignal(0)
  const [responses, setResponses] = createStore<Record<string, { body: unknown; errors: number }>>(
    {},
  )
  const [selected, setSelected] = createSignal<string>()
  const [tab, setTab] = createSignal<'query' | 'variables' | 'response'>('query')
  const [filter, setFilter] = createSignal('')
  const [clearedAt, setClearedAt] = createSignal(-Infinity)
  const parsed = new Map<string, GraphQLOperation[] | null>()
  const requested = new Set<string>()

  let off: (() => void) | undefined
  let disposed = false
  void props.context.services.wait('network').then((service) => {
    if (disposed) return
    setNetwork(service)
    off = service.subscribe(() => setVersion((value) => value + 1))
  })
  onCleanup(() => {
    disposed = true
    off?.()
  })

  const bump = () => setVersion((value) => value + 1)

  const operationsOf = (service: NetworkService, item: NetworkEntry) => {
    if (parsed.has(item.id)) return parsed.get(item.id)
    if (item.postData === undefined && item.hasPostData) {
      parsed.set(item.id, null)
      service
        .getRequestPostData(item.id)
        .then((body) => parsed.set(item.id, parseRequest(item.url, item.method, body) ?? null))
        .then(bump, () => undefined)
      return null
    }
    const operations = parseRequest(item.url, item.method, item.postData) ?? null
    parsed.set(item.id, operations)
    return operations
  }

  const loadResponse = (service: NetworkService, id: string) => {
    if (requested.has(id)) return
    requested.add(id)
    service
      .getResponseBody(id)
      .then(({ body, base64Encoded }) => {
        let response: unknown = base64Encoded ? atob(body) : body
        try {
          response = JSON.parse(response as string)
        } catch {}
        setResponses(id, { body: response, errors: responseErrors(response) })
      })
      .catch(() => setResponses(id, { body: 'The response was not captured.', errors: 0 }))
  }

  const entries = createMemo<Entry[]>(() => {
    version()
    const service = network()
    if (!service) return []
    const result: Entry[] = []
    for (const item of service.list()) {
      const protocol = item.responseHeaders?.['sec-websocket-protocol']
      if (item.type === 'WebSocket' && protocol?.startsWith('graphql')) {
        const operations = socketOperations(item.messages.map(parseFrame))
        operations.forEach(({ id, operation, started, ended = item.end, results }) => {
          if (started <= clearedAt()) return
          result.push({
            key: `${item.id}/${id}/${started}`,
            requestId: item.id,
            url: item.url,
            operations: [operation],
            started,
            duration: ended && ended - started,
            responses: results,
            loaded: ended !== undefined,
            errors: responseErrors(results),
          })
        })
        continue
      }
      if ((item.type !== 'Fetch' && item.type !== 'XHR') || item.start <= clearedAt()) continue
      const operations = operationsOf(service, item)
      if (!operations) continue
      if (item.finished && !item.failed) loadResponse(service, item.id)
      const response = responses[item.id]
      result.push({
        key: item.id,
        requestId: item.id,
        url: item.url,
        operations,
        started: item.start,
        status: item.status,
        duration: item.end === undefined ? undefined : item.end - item.start,
        failed: item.failed,
        responses: response ? [response.body] : [],
        loaded: !!response,
        errors: response?.errors ?? 0,
      })
    }
    return result.sort((a, b) => a.started - b.started)
  })

  const rows = createMemo(() => {
    const query = filter().trim().toLowerCase()
    return entries()
      .filter((entry) => !query || label(entry).toLowerCase().includes(query))
      .reverse()
  })
  const current = () => entries().find((entry) => entry.key === selected())

  return (
    <div class="gql-view">
      <Toolbar>
        <ToolbarButton
          label="Clear"
          onClick={() => {
            setClearedAt(Math.max(-Infinity, ...entries().map((entry) => entry.started)))
            setSelected(undefined)
          }}
        >
          <ClearIcon />
        </ToolbarButton>
        <ToolbarDivider />
        <input
          type="search"
          class="filter"
          placeholder="Filter operations"
          aria-label="Filter operations"
          value={filter()}
          onInput={(event) => setFilter(event.currentTarget.value)}
        />
      </Toolbar>
      <Show
        when={entries().length}
        fallback={
          <EmptyState
            title="No GraphQL requests yet"
            description="Queries, mutations and persisted queries sent with fetch or XHR show up here, from any client."
          />
        }
      >
        <SplitView
          first={
            <ol class="gql-list" aria-label="Operations">
              <Index each={rows()}>
                {(entry) => (
                  <li>
                    <button
                      type="button"
                      class="gql-row"
                      aria-pressed={entry().key === selected()}
                      onClick={() => setSelected(entry().key)}
                    >
                      <span class={`gql-type gql-${entry().operations[0]!.type}`}>
                        {TYPE_LABEL[entry().operations[0]!.type]}
                      </span>
                      <span class="gql-name">{label(entry())}</span>
                      <Show when={entry().errors}>
                        <span class="gql-errors">
                          {entry().errors} error{entry().errors > 1 ? 's' : ''}
                        </span>
                      </Show>
                      <span
                        class="gql-meta"
                        classList={{
                          'gql-failed': !!entry().failed || (entry().status ?? 200) >= 400,
                        }}
                      >
                        {meta(entry())}
                      </span>
                    </button>
                  </li>
                )}
              </Index>
            </ol>
          }
          second={
            <div class="gql-detail">
              <Show when={current()} fallback={<div class="gql-note">Select an operation.</div>}>
                {(entry) => (
                  <>
                    <Tabs
                      tabs={[
                        { id: 'query', label: 'Query' },
                        { id: 'variables', label: 'Variables' },
                        { id: 'response', label: 'Response', badge: entry().errors || undefined },
                      ]}
                      active={tab()}
                      onChange={(id) => setTab(id as 'query' | 'variables' | 'response')}
                    />
                    <div class="gql-body" tabindex="0">
                      <Switch>
                        <Match when={tab() === 'query'}>
                          <For each={entry().operations}>
                            {(operation) => (
                              <Show
                                when={operation.query}
                                fallback={
                                  <div class="gql-note">Persisted query {operation.hash}</div>
                                }
                              >
                                <CodeView code={operation.query.trim()} />
                              </Show>
                            )}
                          </For>
                          <div class="gql-url">{entry().url}</div>
                          <Show when={commandsOf(props.context).has(REVEAL)}>
                            <button
                              type="button"
                              class="button"
                              onClick={() =>
                                void commandsOf(props.context).execute(REVEAL, entry().requestId)
                              }
                            >
                              Reveal in Network panel
                            </button>
                          </Show>
                        </Match>
                        <Match when={tab() === 'variables'}>
                          <Index each={entry().operations}>
                            {(operation) => (
                              <StableTree
                                value={operation().variables ?? NO_VARIABLES}
                                expandDepth={2}
                              />
                            )}
                          </Index>
                        </Match>
                        <Match when={tab() === 'response'}>
                          <For each={entry().responses}>{(value) => <Result value={value} />}</For>
                          <Show when={!entry().responses.length}>
                            <div class="gql-note">
                              {entry().failed ??
                                (entry().loaded
                                  ? 'No results were received.'
                                  : 'Waiting for the response…')}
                            </div>
                          </Show>
                        </Match>
                      </Switch>
                    </div>
                  </>
                )}
              </Show>
            </div>
          }
        />
      </Show>
    </div>
  )
}

function ApolloView(props: { version: number }) {
  const [tab, setTab] = createSignal<'queries' | 'cache'>('queries')
  const [index, setIndex] = createSignal(0)
  const [selected, setSelected] = createSignal<string>()
  const [filter, setFilter] = createSignal('')

  const clients = () => (props.version, apolloClients())
  const client = () => clients()[Math.min(index(), clients().length - 1)]
  const queries = () => (props.version, client() ? watchedQueries(client()!) : [])
  const query = () => queries().find((item) => item.id === selected())
  const cache = createMemo(() => {
    void props.version
    return tab() === 'cache' && client() ? cacheContents(client()!) : {}
  })
  const cacheIds = () => {
    const needle = filter().trim().toLowerCase()
    return Object.keys(cache()).filter((id) => id.toLowerCase().includes(needle))
  }

  return (
    <div class="gql-view">
      <Toolbar>
        <Show when={clients().length > 1}>
          <select
            class="select"
            aria-label="Client"
            value={index()}
            onChange={(event) => setIndex(Number(event.currentTarget.value))}
          >
            <For each={clients()}>{(_, i) => <option value={i()}>Client {i() + 1}</option>}</For>
          </select>
          <ToolbarDivider />
        </Show>
        <input
          type="search"
          class="filter"
          placeholder={tab() === 'cache' ? 'Filter cache ids' : 'Filter queries'}
          aria-label="Filter"
          value={filter()}
          onInput={(event) => setFilter(event.currentTarget.value)}
        />
        <span class="gql-version">{client()?.version ? `Apollo ${client()!.version}` : ''}</span>
      </Toolbar>
      <Tabs
        tabs={[
          { id: 'queries', label: 'Queries', badge: queries().length },
          { id: 'cache', label: 'Cache' },
        ]}
        active={tab()}
        onChange={(id) => setTab(id as 'queries' | 'cache')}
      />
      <Switch>
        <Match when={tab() === 'queries'}>
          <SplitView
            first={
              <ol class="gql-list" aria-label="Watched queries">
                <Index
                  each={queries().filter(
                    (item) =>
                      !filter() || item.name.toLowerCase().includes(filter().trim().toLowerCase()),
                  )}
                >
                  {(item) => (
                    <li>
                      <button
                        type="button"
                        class="gql-row"
                        aria-pressed={item().id === selected()}
                        onClick={() => setSelected(item().id)}
                      >
                        <span class="gql-type gql-query">Q</span>
                        <span class="gql-name">{item().name}</span>
                        <span class="gql-meta" classList={{ 'gql-failed': !!item().error }}>
                          {item().error
                            ? 'error'
                            : item().loading
                              ? 'loading'
                              : (item().fetchPolicy ?? '')}
                        </span>
                      </button>
                    </li>
                  )}
                </Index>
              </ol>
            }
            second={
              <div class="gql-body" tabindex="0">
                <Show when={query()} fallback={<div class="gql-note">Select a query.</div>}>
                  {(item) => (
                    <>
                      <h2 class="gql-heading">Variables</h2>
                      <StableTree value={item().variables ?? NO_VARIABLES} expandDepth={2} />
                      <h2 class="gql-heading">Data</h2>
                      <StableTree value={item().data ?? null} expandDepth={2} />
                      <Show when={item().error}>
                        <h2 class="gql-heading">Error</h2>
                        <JsonTree value={String(item().error)} />
                      </Show>
                      <h2 class="gql-heading">Query</h2>
                      <CodeView code={item().query.trim()} />
                    </>
                  )}
                </Show>
              </div>
            }
          />
        </Match>
        <Match when={tab() === 'cache'}>
          <div class="gql-body gql-cache" tabindex="0">
            <For each={cacheIds()} fallback={<div class="gql-note">The cache is empty.</div>}>
              {(id) => <StableTree name={id} value={cache()[id]} expandDepth={0} />}
            </For>
          </div>
        </Match>
      </Switch>
    </div>
  )
}

const REVEAL = 'network.reveal'

// Network panels without this command do not declare its type.
interface OptionalCommands {
  has(id: string): boolean
  execute(id: string, ...args: unknown[]): Promise<unknown>
}

const commandsOf = (context: PluginContext) => context.commands as unknown as OptionalCommands

export function GraphQLPanel(props: { context: PluginContext }) {
  const [view, setView] = createSignal<'operations' | 'apollo'>('operations')
  const [version, setVersion] = createSignal(0)
  const timer = setInterval(
    () => props.context.ui.isActive() && setVersion((value) => value + 1),
    POLL_MS,
  )
  onCleanup(() => clearInterval(timer))
  const hasApollo = () => (version(), apolloClients().length > 0)

  return (
    <div class="gql">
      <Show when={hasApollo()}>
        <Tabs
          tabs={[
            { id: 'operations', label: 'Operations' },
            { id: 'apollo', label: 'Apollo' },
          ]}
          active={view()}
          onChange={(id) => setView(id as 'operations' | 'apollo')}
        />
      </Show>
      <div class="gql-views">
        <div class="gql-pane" hidden={view() !== 'operations' && hasApollo()}>
          <OperationsView context={props.context} />
        </div>
        <Show when={hasApollo() && view() === 'apollo'}>
          <div class="gql-pane">
            <ApolloView version={version()} />
          </div>
        </Show>
      </div>
    </div>
  )
}
