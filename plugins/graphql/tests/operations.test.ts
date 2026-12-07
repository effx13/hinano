import { describe, expect, it } from 'vitest'
import { describeDocument, parseRequest, responseErrors } from '../src/operations'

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
})
