/** The parts of an Apollo Client instance the panel reads. */
export interface ApolloClientLike {
  version?: string
  cache?: { extract?(optimistic?: boolean): Record<string, unknown> }
  getObservableQueries?(
    include?: 'all' | 'active',
  ): Map<string, ObservableQueryLike> | Set<ObservableQueryLike>
}

interface ObservableQueryLike {
  queryName?: string
  options?: {
    query?: {
      loc?: { source?: { body?: string } }
      definitions?: Array<{ name?: { value?: string } }>
    }
    fetchPolicy?: string
  }
  query?: {
    loc?: { source?: { body?: string } }
    definitions?: Array<{ name?: { value?: string } }>
  }
  variables?: unknown
  getCurrentResult?(): {
    data?: unknown
    loading?: boolean
    error?: unknown
    networkStatus?: number
  }
}

export interface WatchedQuery {
  id: string
  name: string
  query: string
  variables: unknown
  fetchPolicy: string | undefined
  loading: boolean
  error: unknown
  data: unknown
}

/**
 * Apollo Client instances that registered for devtools: `window.__APOLLO_CLIENT__`, set by
 * Apollo Client 3 in development, and the `Symbol.for('apollo.devtools')` list used by 3.11+
 * and 4.
 */
export function apolloClients(win: object = globalThis): ApolloClientLike[] {
  const host = win as Record<string | symbol, unknown>
  const clients: ApolloClientLike[] = []
  const add = (value: unknown) => {
    if (value && typeof value === 'object' && !clients.includes(value as ApolloClientLike)) {
      clients.push(value as ApolloClientLike)
    }
  }
  const registered = host[Symbol.for('apollo.devtools')]
  if (Array.isArray(registered)) registered.forEach(add)
  add(host.__APOLLO_CLIENT__)
  return clients
}

/** Queries the client is watching, with their latest result. */
export function watchedQueries(client: ApolloClientLike): WatchedQuery[] {
  let queries: Map<string, ObservableQueryLike> | Set<ObservableQueryLike> | undefined
  try {
    queries = client.getObservableQueries?.('all')
  } catch {
    return []
  }
  // Apollo 3 returns a Map by query id, Apollo 4 a Set.
  const entries: Array<[string, ObservableQueryLike]> =
    queries instanceof Map
      ? [...queries.entries()]
      : [...(queries ?? [])].map((query, index) => [
          String((query as { queryId?: string }).queryId ?? index),
          query,
        ])
  return entries.map(([id, query]) => {
    let result: ReturnType<NonNullable<ObservableQueryLike['getCurrentResult']>> = {}
    try {
      result = query.getCurrentResult?.() ?? {}
    } catch {}
    const document = query.query ?? query.options?.query
    const named = document?.definitions?.find((definition) => definition.name?.value)?.name?.value
    return {
      id,
      name: query.queryName || named || 'Anonymous query',
      query: document?.loc?.source?.body ?? '',
      variables: query.variables,
      fetchPolicy: query.options?.fetchPolicy,
      loading: !!result.loading,
      error: result.error,
      data: result.data,
    }
  })
}

/** The normalized cache, keyed by entity id such as `Book:1` and `ROOT_QUERY`. */
export function cacheContents(client: ApolloClientLike): Record<string, unknown> {
  try {
    return client.cache?.extract?.(true) ?? {}
  } catch {
    return {}
  }
}
