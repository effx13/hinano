import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin, Unsubscribe } from '@noah/plugin-kit'
import type { RequestId } from '@noah/protocol'
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { networkDomain } from './agent'
import { NetworkPanel } from './panel'
import { createNetworkStore } from './store'
import type { NetworkEntry, NetworkStore, ResponseBody } from './store'
import css from './styles.css?inline'

export { networkDomain } from './agent'
export { toCurl, toFetch } from './format'
export type { NetworkEntry, NetworkMessage, ResponseBody } from './store'

/** Read-only access to the requests captured by the Network panel. */
export interface NetworkService {
  /** Requests in the order they started, oldest first. At most the last 500 are kept. */
  list(): readonly NetworkEntry[]
  /** Calls the listener after requests are added, updated or cleared. */
  subscribe(listener: () => void): Unsubscribe
  /** Response body as text, or base64 for binary data. Bodies over 1 MB are truncated. */
  getResponseBody(requestId: RequestId): Promise<ResponseBody>
  getRequestPostData(requestId: RequestId): Promise<string>
}

declare module '@noah/plugin-kit' {
  interface NoahServices {
    network: NetworkService
  }
}

const PRESERVE_LOG = 'preserveLog'

/** Requests made by the page with headers, timing and bodies. */
export function networkPlugin(): NoahPlugin {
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

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <NetworkPanel store={store!} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default networkPlugin
