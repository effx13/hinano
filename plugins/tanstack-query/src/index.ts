import { definePlugin } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import type { QueryClient } from '@tanstack/query-core'
import { renderEmbed } from './embed'
import { createOnlineManager } from './online'
import { collectGlobal, createTargets } from './targets'
import type { Targets } from './targets'
import type { OnlineManager, QueryFrameGlobals } from './types'

export interface TanstackQueryPluginOptions {
  /** The QueryClient to inspect, or several keyed by the name shown in the client picker. */
  client?: QueryClient | Record<string, QueryClient>
  /** The page's `onlineManager` from `@tanstack/query-core`, used by the offline toggle. */
  onlineManager?: OnlineManager
}

/** Global that TanStack Query's browser extension reads, which noah picks up too. */
export const QUERY_CLIENT_GLOBAL = '__TANSTACK_QUERY_CLIENT__'

function isQueryClient(value: unknown): value is QueryClient {
  return typeof (value as QueryClient | undefined)?.getQueryCache === 'function'
}

/**
 * The official TanStack Query devtools as a noah panel. Without options it shows the client
 * assigned to `window.__TANSTACK_QUERY_CLIENT__`.
 *
 * @example
 * init({ plugins: [tanstackQueryPlugin({ client: queryClient })] })
 */
export function tanstackQueryPlugin(options: TanstackQueryPluginOptions = {}): NoahPlugin {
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
              text: 'Or pass it to the plugin when you install noah from npm:',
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
