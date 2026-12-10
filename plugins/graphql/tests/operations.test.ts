import { describe, expect, it } from 'vitest'
import { describeDocument, parseRequest, responseErrors, socketOperations } from '../src/operations'

const sent = (message: object, timestamp: number) => ({ sent: true, timestamp, message })
const received = (message: object, timestamp: number) => ({ sent: false, timestamp, message })

describe('GraphQL requests', () => {
  it('reads JSON bodies, batches and GET requests', () => {
    expect(
      parseRequest(
        '/graphql',
        'POST',
        JSON.stringify({
          query: 'query Books($n: Int) { books(n: $n) { id } }',
          variables: { n: 2 },
        }),
      ),
    ).toEqual([
      {
        type: 'query',
        name: 'Books',
        query: 'query Books($n: Int) { books(n: $n) { id } }',
        variables: { n: 2 },
        hash: undefined,
      },
    ])

    const batch = parseRequest(
      '/graphql',
      'POST',
      JSON.stringify([{ query: 'mutation Add { add }' }, { query: '{ me { id } }' }]),
    )!
    expect(batch.map((operation) => [operation.type, operation.name])).toEqual([
      ['mutation', 'Add'],
      ['query', undefined],
    ])

    const get = parseRequest(
      '/graphql?operationName=Me&extensions=' +
        encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: 'abc' } })),
      'GET',
    )!
    expect(get[0]).toMatchObject({ name: 'Me', query: '', hash: 'abc' })
  })

  it('ignores requests that are not GraphQL', () => {
    expect(parseRequest('/api', 'POST', '{"name":"x"}')).toBeUndefined()
    expect(parseRequest('/api', 'POST', 'a=1')).toBeUndefined()
    expect(parseRequest('/api?q=1', 'GET')).toBeUndefined()
    expect(parseRequest('/search?query=query+tuning', 'GET')).toBeUndefined()
    expect(parseRequest('/search', 'POST', '{"query":"shoes"}')).toBeUndefined()
    expect(parseRequest('/_search', 'POST', '{"query":{"match":{}}}')).toBeUndefined()
    expect(parseRequest('/api', 'POST', '{"documentId":"42"}')).toBeUndefined()
  })

  it('picks the named operation and skips strings and comments', () => {
    const document =
      '# query Fake\nfragment F on User { name(arg: "mutation X") }\nquery A { a }\nmutation B { b }'
    expect(describeDocument(document, 'B')).toEqual({ type: 'mutation', name: 'B' })
    expect(describeDocument(document)).toEqual({ type: 'query', name: 'A' })
    expect(describeDocument('subscription { tick }')).toEqual({
      type: 'subscription',
      name: undefined,
    })
  })

  it('counts errors in responses', () => {
    expect(responseErrors({ data: null, errors: [{}, {}] })).toBe(2)
    expect(responseErrors([{ data: {} }, { errors: [{}] }])).toBe(1)
  })

  it('reads commented documents, persisted documents and file uploads', () => {
    expect(
      parseRequest('/', 'POST', JSON.stringify({ query: '# hi\n\n  query A {a}' }))![0]!.name,
    ).toBe('A')
    expect(
      parseRequest('/', 'POST', JSON.stringify({ documentId: 'x1', variables: {} }))![0],
    ).toMatchObject({ hash: 'x1', query: '' })
    const form = new URLSearchParams({
      operations: JSON.stringify({ query: 'mutation Up($f: Upload) { up(f: $f) }' }),
      map: '{}',
    })
    expect(parseRequest('/', 'POST', form.toString())![0]).toMatchObject({
      type: 'mutation',
      name: 'Up',
    })
  })

  it('follows operations over a WebSocket', () => {
    const payload = { query: 'subscription Ticks { tick }' }
    const [ticks, bad, ...rest] = socketOperations([
      sent({ type: 'connection_init' }, 1),
      received({ type: 'connection_ack' }, 2),
      sent({ id: '1', type: 'subscribe', payload }, 3),
      received({ id: '1', type: 'next', payload: { data: { tick: 1 } } }, 4),
      sent({ id: '2', type: 'start', payload: { query: '{ bad }' } }, 5),
      { sent: false, timestamp: 5, message: undefined },
      received({ id: '2', type: 'error', payload: { message: 'no' } }, 6),
      received({ id: '1', type: 'next', payload: { data: { tick: 2 } } }, 7),
      sent({ id: '1', type: 'complete' }, 8),
      received({ id: '1', type: 'next', payload: { data: { tick: 3 } } }, 9),
    ])
    expect(rest).toEqual([])
    expect(ticks).toMatchObject({ operation: { type: 'subscription', name: 'Ticks' }, ended: 8 })
    expect(ticks!.results).toEqual([{ data: { tick: 1 } }, { data: { tick: 2 } }])
    expect(bad).toMatchObject({ ended: 6, results: [{ errors: [{ message: 'no' }] }] })
  })
})
