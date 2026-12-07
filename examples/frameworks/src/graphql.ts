import { ApolloClient, HttpLink, InMemoryCache, gql } from '@apollo/client'

const client = new ApolloClient({
  cache: new InMemoryCache(),
  link: new HttpLink({ uri: '/api/graphql' }),
  devtools: { enabled: true },
})

client
  .watchQuery({
    query: gql`
      query Books {
        books {
          id
          title
        }
      }
    `,
  })
  .subscribe(() => undefined)

const app = document.getElementById('app')!
const button = (id: string, text: string, run: () => unknown) => {
  const element = document.createElement('button')
  element.id = id
  element.textContent = text
  element.onclick = () => void Promise.resolve(run()).catch(() => undefined)
  app.append(element)
}
button('add', 'Add book', () =>
  client.mutate({
    mutation: gql`
      mutation AddBook($title: String!) {
        addBook(title: $title) {
          id
          title
        }
      }
    `,
    variables: { title: 'Ubik' },
  }),
)
button('broken', 'Broken query', () =>
  client.query({
    query: gql`
      query Broken {
        broken
      }
    `,
    fetchPolicy: 'network-only',
  }),
)
