import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin, Unsubscribe } from '@hinano/plugin-kit'
import type { RequestId } from '@hinano/protocol'
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { networkDomain } from './agent'
import { createNetworkStore } from './store'
import type { NetworkEntry, NetworkStore, ResponseBody } from './store'

const loadPanel = lazy(() => import('./lazy'))

export { networkDomain } from './agent'
export { toCurl, toFetch } from './format'
export type { NetworkEntry, NetworkMessage, ResponseBody } from './store'

/**
 * Read-only access to the requests captured by the Network panel, for other plugins that want
 * to build on them (a GraphQL inspector, a HAR exporter, an API mock recorder).
 *
 * {@link networkPlugin} provides it under the `network` service id during `setup`, so it is
 * available as soon as the plugin is added, even if the Network tab is never opened.
 *
 * @remarks
 * The service sees exactly what the panel shows: pausing recording in the panel stops new
 * entries, and clearing the panel or a page navigation (unless "Preserve log" is on) empties
 * the list. Use `context.services.wait('network')` rather than `get`, because plugin setup
 * order is not guaranteed and the Network plugin may be absent (for example with
 * `init({ defaults: false })`), in which case `wait` never resolves.
 *
 * @example
 * import { definePlugin } from '@hinano/plugin-kit'
 * import type {} from '@hinano/devtools/network'
 *
 * export const slowRequests = definePlugin({
 *   id: 'slow-requests',
 *   name: 'Slow requests',
 *   setup(context) {
 *     let off: (() => void) | undefined
 *     void context.services.wait('network').then((network) => {
 *       off = network.subscribe(() => {
 *         const slow = network
 *           .list()
 *           .filter((entry) => entry.end !== undefined && entry.end - entry.start > 1000)
 *         context.ui.setBadge(slow.length || undefined)
 *       })
 *     })
 *     return () => off?.()
 *   },
 * })
 *
 * @see {@link NetworkEntry} for the shape of each request.
 */
export interface NetworkService {
  /**
   * Returns the captured requests in the order they started, oldest first. Only the last 500
   * are kept. Each call returns a new array; the entries in it keep updating as responses
   * arrive.
   */
  list(): readonly NetworkEntry[]
  /**
   * Calls `listener` after requests are added, updated or cleared. Updates are batched, so the
   * listener runs at most once per microtask with no arguments; call {@link NetworkService.list}
   * to read the new state.
   *
   * @param listener - Called after each batch of changes.
   * @returns A function that removes the listener.
   */
  subscribe(listener: () => void): Unsubscribe
  /**
   * Fetches the response body of a captured request. Results are cached per request.
   *
   * @param requestId - {@link NetworkEntry.id} of the request.
   * @returns The body as text, or base64 for binary data. Text over 1 MB and binary data over
   * 256 KB come back with `truncated: true`.
   * @throws When the request is unknown, was evicted, or has no body (for example a failed
   * request or a WebSocket).
   */
  getResponseBody(requestId: RequestId): Promise<ResponseBody>
  /**
   * Fetches the full request body, including bodies over 64 KB that are not inlined in
   * {@link NetworkEntry.postData}. Bodies are kept up to 1 MB.
   *
   * @param requestId - {@link NetworkEntry.id} of the request.
   * @returns The request body as text.
   * @throws When the request is unknown or had no body.
   */
  getRequestPostData(requestId: RequestId): Promise<string>
}

declare module '@hinano/plugin-kit' {
  interface HinanoCommands {
    /**
     * Opens the Network panel with a captured request selected.
     *
     * Registered by {@link networkPlugin} during `setup`. Nothing is selected when the request is
     * no longer in the list.
     *
     * @param requestId - {@link NetworkEntry.id} of the request.
     *
     * @example
     * const [request] = context.services.get('network')?.list() ?? []
     * if (request) await context.commands.execute('network.reveal', request.id)
     */
    'network.reveal': (requestId: RequestId) => void
  }
  interface HinanoServices {
    /**
     * Captured requests from the Network panel, provided by {@link networkPlugin}.
     *
     * @see {@link NetworkService}
     */
    network: NetworkService
  }
}

const PRESERVE_LOG = 'preserveLog'

/**
 * Creates the Network panel: every request the page makes, with headers, timing, request and
 * response bodies, WebSocket and EventSource messages, filters, replay, and copy as cURL or
 * `fetch`.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself
 * only when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * Besides the tab, the plugin:
 * - installs {@link networkDomain} in the page agent, which captures requests even while the
 *   panel is closed;
 * - provides the {@link NetworkService} as the `network` service and registers the `network.reveal`
 *   command during `setup`;
 * - shows the number of failed requests (network errors and HTTP 4xx/5xx) as the tab badge;
 * - adds a "Preserve log" switch to the Settings panel, saved in the plugin storage under
 *   `preserveLog` (`localStorage` key `hinano:plugin:network:preserveLog`). It is off by default,
 *   so the list clears when the page navigates or calls `history.pushState`.
 *
 * @returns A new plugin instance with id `network`. Create one per hinano instance.
 *
 * @example
 * import { init, consolePlugin, networkPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [consolePlugin(), networkPlugin()] })
 *
 * @see {@link NetworkService} to read the captured requests from another plugin.
 */
export function networkPlugin(): HinanoPlugin {
  let store: NetworkStore | undefined

  return definePlugin({
    id: 'network',
    name: 'Network',
    order: 30,
    agent: networkDomain,

    setup(context) {
      const [preserveLog, setPreserveLog] = createSignal(context.storage.get(PRESERVE_LOG, false))
      const current = createNetworkStore(context.session, {
        onFailedCount: (count) => context.ui.setBadge(count || undefined),
        preserveLog,
      })
      store = current

      const offs = [
        context.services.provide('network', {
          list: current.snapshot,
          subscribe: current.subscribe,
          getResponseBody: current.getResponseBody,
          getRequestPostData: current.getRequestPostData,
        }),
        context.commands.register('network.reveal', (requestId) => {
          current.select(requestId)
          context.ui.show('network')
        }),
        context.extensions.contribute('settings.section', {
          id: 'network',
          title: 'Network',
          render(container) {
            return render(
              () => (
                <label class="field">
                  <span>
                    Preserve log
                    <span class="muted"> Keep requests when the page changes its URL</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={preserveLog()}
                    onChange={(event) => {
                      setPreserveLog(event.currentTarget.checked)
                      context.storage.set(PRESERVE_LOG, event.currentTarget.checked)
                    }}
                  />
                </label>
              ),
              container,
            )
          },
        }),
      ]

      return () => {
        offs.forEach((off) => off())
        current.dispose()
        store = undefined
      }
    },

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context, store!)),
  })
}

export default networkPlugin
