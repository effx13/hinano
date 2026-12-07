export type OperationType = 'query' | 'mutation' | 'subscription'

/** One GraphQL operation found in a request. Batched requests hold several. */
export interface GraphQLOperation {
  type: OperationType
  /** `operationName`, or the name in the document, or `undefined` for anonymous ones. */
  name: string | undefined
  /** The document text. Empty for persisted queries sent by hash only. */
  query: string
  variables: unknown
  /** `extensions.persistedQuery.sha256Hash` when the request used persisted queries. */
  hash?: string
}

interface Payload {
  query?: unknown
  operationName?: unknown
  variables?: unknown
  extensions?: { persistedQuery?: { sha256Hash?: unknown } }
}

const DEFINITION = /\b(query|mutation|subscription)\b\s*([_A-Za-z][_0-9A-Za-z]*)?/g

/** Type and name of the operation to run in a document, as GraphQL servers pick it. */
export function describeDocument(
  query: string,
  operationName?: string,
): { type: OperationType; name: string | undefined } {
  const text = query.replace(/#[^\n]*/g, '').replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\])*"/g, '""')
  const definitions = [...text.matchAll(DEFINITION)].map((match) => ({
    type: match[1] as OperationType,
    name: match[2],
  }))
  const chosen = operationName
    ? definitions.find((definition) => definition.name === operationName)
    : definitions[0]
  if (chosen) return { type: chosen.type, name: operationName ?? chosen.name }
  return { type: 'query', name: operationName }
}

function fromPayload(payload: Payload): GraphQLOperation | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const hash = payload.extensions?.persistedQuery?.sha256Hash
  if (typeof payload.query !== 'string' && typeof hash !== 'string') return undefined
  const query = typeof payload.query === 'string' ? payload.query : ''
  const operationName =
    typeof payload.operationName === 'string' ? payload.operationName : undefined
  return {
    ...describeDocument(query, operationName),
    query,
    variables: payload.variables,
    hash: typeof hash === 'string' ? hash : undefined,
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The GraphQL operations in an HTTP request, or `undefined` when it is not GraphQL.
 * Recognizes JSON POST bodies (single or batched), and GET requests with a `query` or
 * persisted-query `extensions` parameter, which covers Apollo, urql, Relay and plain
 * `fetch`.
 */
export function parseRequest(
  url: string,
  method: string,
  body?: string,
): GraphQLOperation[] | undefined {
  if (method.toUpperCase() === 'GET') {
    let params: URLSearchParams
    try {
      params = new URL(url, 'http://localhost').searchParams
    } catch {
      return undefined
    }
    if (!params.has('query') && !params.has('extensions')) return undefined
    const operation = fromPayload({
      query: params.get('query') ?? undefined,
      operationName: params.get('operationName') ?? undefined,
      variables: params.has('variables') ? parseJson(params.get('variables')!) : undefined,
      extensions: params.has('extensions')
        ? (parseJson(params.get('extensions')!) as Payload['extensions'])
        : undefined,
    })
    return operation ? [operation] : undefined
  }

  if (!body) return undefined
  const trimmed = body.trimStart()
  if (trimmed[0] !== '{' && trimmed[0] !== '[') return undefined
  const parsed = parseJson(trimmed)
  const payloads = Array.isArray(parsed) ? parsed : [parsed]
  const operations = payloads.map((payload) => fromPayload(payload as Payload))
  if (!operations.length || operations.some((operation) => !operation)) return undefined
  return operations as GraphQLOperation[]
}

/** Number of `errors` in a GraphQL response body, which servers often send with status 200. */
export function responseErrors(body: unknown): number {
  const results = Array.isArray(body) ? body : [body]
  return results.reduce<number>((total, result) => {
    const errors = (result as { errors?: unknown } | null)?.errors
    return total + (Array.isArray(errors) ? errors.length : 0)
  }, 0)
}
