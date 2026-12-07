import { describe, expect, it } from 'vitest'
import { apolloClients, cacheContents, watchedQueries } from '../src/apollo'

const BOOKS = 'query Books { books { id title } }'
const result = { data: { books: [{ __typename: 'Book', id: '1', title: 'Dune' }] } }

describe('apollo', () => {
  it('reads Apollo Client 4', async () => {
    const { ApolloClient, ApolloLink, InMemoryCache, gql } = await import('@apollo/client')
    const { of } = await import('rxjs')
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(() => of(result)),
      devtools: { enabled: true },
    })
    expect(apolloClients()).toContain(client)

    const subscription = client.watchQuery({ query: gql(BOOKS) }).subscribe(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const [watched] = watchedQueries(client as never)
    expect(watched).toMatchObject({ name: 'Books', loading: false, data: result.data })
    expect(watched!.query).toContain('books')
    expect(cacheContents(client as never)).toHaveProperty(['Book:1', 'title'], 'Dune')
    subscription.unsubscribe()
  })

  it('reads Apollo Client 3', async () => {
    const { ApolloClient, ApolloLink, InMemoryCache, gql, Observable } = await import('apollo3')
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(() => Observable.of(result)),
      connectToDevTools: true,
    })
    expect(apolloClients()).toContain(client)
    const subscription = client.watchQuery({ query: gql(BOOKS) }).subscribe(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(watchedQueries(client as never)[0]).toMatchObject({ name: 'Books', data: result.data })
    subscription.unsubscribe()
  })
})
