import { definePlugin } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import type { QueryClient } from '@tanstack/query-core'
import { renderEmbed } from './embed'
import { createOnlineManager } from './online'
import { collectGlobal, createTargets } from './targets'
import type { Targets } from './targets'
import type { OnlineManager, QueryFrameGlobals } from './types'

/**
 * Options for {@link tanstackQueryPlugin}. Both are optional: without them the plugin still
 * finds a client assigned to {@link QUERY_CLIENT_GLOBAL}.
 */
export interface TanstackQueryPluginOptions {
  /**
   * The `QueryClient` to inspect, or several keyed by the name shown in the client picker,
   * such as `{ app: queryClient, admin: adminClient }`.
   *
   * These are listed before any client found on {@link QUERY_CLIENT_GLOBAL}, and the first one
   * is selected when the panel opens. A single client is labelled `QueryClient`. The picker
   * appears once there are two or more clients; at most 8 are kept, dropping the oldest one
   * that is not selected.
   *
   * @default undefined, so only clients assigned to `window.__TANSTACK_QUERY_CLIENT__` are shown
   */
  client?: QueryClient | Record<string, QueryClient>
  /**
   * The page's `onlineManager` from `@tanstack/query-core` (or re-exported by
   * `@tanstack/react-query` and the other adapters), which the devtools' offline toggle drives.
   *
   * Pass it when the app replaced the default online detection with
   * `onlineManager.setEventListener`, as React Native and some hybrid apps do. Otherwise the
   * default is enough: it fakes going offline and online by dispatching `offline` and `online`
   * events on `window`, which Query's default online manager listens to.
   *
   * @default a stand-in that follows `navigator.onLine` and dispatches window events
   */
  onlineManager?: OnlineManager
}

/**
 * Name of the global the TanStack Query browser extension reads, `__TANSTACK_QUERY_CLIENT__`.
 * {@link tanstackQueryPlugin} watches it too, so a page set up for the extension works with
 * hinano without any options.
 *
 * Every value assigned to it, before or after the plugin is added, becomes a client in the
 * picker, labelled `window.__TANSTACK_QUERY_CLIENT__`, then `#2`, `#3` and so on. Assigning the
 * same client again is ignored.
 *
 * @example
 * const queryClient = new QueryClient()
 * window.__TANSTACK_QUERY_CLIENT__ = queryClient
 */
export const QUERY_CLIENT_GLOBAL = '__TANSTACK_QUERY_CLIENT__'

function isQueryClient(value: unknown): value is QueryClient {
  return typeof (value as QueryClient | undefined)?.getQueryCache === 'function'
}

/**
 * Creates a panel that runs the official TanStack Query devtools (`@tanstack/query-devtools`)
 * against the page's `QueryClient`: queries and mutations with their state, data and timing,
 * and actions to refetch, invalidate, reset, remove, or force loading, error and offline states.
 * It works with every adapter (React, Vue, Solid, Svelte, Angular) because it talks to the
 * framework-agnostic client.
 *
 * During `setup` it registers the clients from `options` and starts watching
 * {@link QUERY_CLIENT_GLOBAL}, so clients created before or after the plugin is added are both
 * found. Nothing heavy runs until the tab is first opened, when the devtools bundle is loaded
 * into an isolated frame. Until a client exists, the tab explains how to expose one.
 *
 * In the script-tag build it ships as a lazy bundled integration with id `tanstack-query`: load
 * it with `Hinano.init().load('tanstack-query')`, `data-plugins="tanstack-query"`, or the
 * Integrations list in Settings. That copy is created without options and relies on the global.
 *
 * @remarks
 * Requires `@tanstack/query-core` v5 (any v5 adapter brings it). On pages with a Content
 * Security Policy the devtools frame needs the nonce from the hinano script tag; otherwise the tab
 * reports that the page blocked its script. The plugin id is fixed, so add it only once per
 * hinano instance and pass every client through one `client` record.
 *
 * @param options - Clients to inspect and the page's `onlineManager`. Defaults to `{}`.
 * @returns A new plugin instance with id `tanstack-query`.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { tanstackQueryPlugin } from '@hinano/devtools/tanstack-query'
 * import { QueryClient, onlineManager } from '@tanstack/react-query'
 *
 * export const queryClient = new QueryClient()
 *
 * init({ plugins: [tanstackQueryPlugin({ client: queryClient, onlineManager })] })
 *
 * @example
 * tanstackQueryPlugin({ client: { app: queryClient, analytics: analyticsClient } })
 *
 * @see {@link TanstackQueryPluginOptions}
 * @see {@link https://tanstack.com/query/latest/docs/framework/react/devtools | TanStack Query Devtools}
 */
export function tanstackQueryPlugin(options: TanstackQueryPluginOptions = {}): HinanoPlugin {
  let targets: Targets<QueryClient> | undefined
  let onlineManager: OnlineManager | undefined

  return definePlugin({
    id: 'tanstack-query',
    name: 'TanStack Query',
    order: 60,

    setup() {
      targets = createTargets<QueryClient>()
      onlineManager = options.onlineManager ?? createOnlineManager()

      const { client } = options
      if (isQueryClient(client)) targets.add(client, 'QueryClient')
      else for (const [name, value] of Object.entries(client ?? {})) targets.add(value, name)

      return collectGlobal(targets, QUERY_CLIENT_GLOBAL)
    },

    render(container, context) {
      return renderEmbed<QueryClient>(container, {
        context,
        targets: targets!,
        title: 'TanStack Query devtools',
        pickerLabel: 'Client',
        empty: {
          title: 'No QueryClient found',
          steps: [
            {
              text: 'Expose your client the way the TanStack Query browser extension expects:',
              code: 'window.__TANSTACK_QUERY_CLIENT__ = queryClient',
            },
            {
              text: 'Or pass it to the plugin when you install hinano from npm:',
              code: 'init({ plugins: [tanstackQueryPlugin({ client: queryClient })] })',
            },
          ],
        },
        code: () => import('./frame-code').then((module) => module.default),
        globals: (client) => ({ client, onlineManager }),
        retarget: (globals, client) => (globals as QueryFrameGlobals).setClient?.(client),
      })
    },
  })
}

export default tanstackQueryPlugin
