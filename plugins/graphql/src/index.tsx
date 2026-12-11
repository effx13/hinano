import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { GraphQLPanel } from './panel'
import css from './styles.css?inline'

/**
 * GraphQL panel: every query, mutation and persisted query the page sends, with its
 * document, variables, response and GraphQL errors (which servers usually send with status
 * 200, so the Network panel shows them as successful). With Apollo Client it adds the
 * watched queries and the normalized cache.
 *
 * Operations are read from the `network` service of the Network panel, so they work with any
 * client (Apollo, urql, Relay, graphql-request or plain `fetch`) over `fetch` or XHR,
 * including batched requests, GET requests, file uploads and requests sent before the panel
 * opened. Subscriptions over WebSocket are listed with the results received so far when the
 * socket uses the `graphql-transport-ws` or `graphql-ws` protocol; the Network panel keeps the
 * last 500 messages of a socket, so a subscription started before those is missing.
 * Clearing the Network panel or a navigation without "Preserve log" also clears this list,
 * and without the Network panel the list stays empty. Apollo Client is found through the handle it registers for
 * devtools in development (`connectToDevTools` in Apollo 3, `devtools.enabled` in 3.11+).
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { graphqlPlugin } from '@hinano/devtools/graphql'
 *
 * init({ plugins: [graphqlPlugin] })
 */
export const graphqlPlugin = definePlugin({
  id: 'graphql',
  name: 'GraphQL',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <GraphQLPanel context={context} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { apolloClients, cacheContents, watchedQueries } from './apollo'
export type { ApolloClientLike, WatchedQuery } from './apollo'
export { describeDocument, parseRequest, responseErrors, socketOperations } from './operations'
export type { GraphQLOperation, OperationType, SocketFrame, SocketOperation } from './operations'

export default graphqlPlugin
