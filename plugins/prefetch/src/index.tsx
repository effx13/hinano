import { createObjectAccess } from '@hinano/agent'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { PrefetchPanel } from './panel'
import css from './styles.css?inline'
import { createTracker } from './tracker'
import type { NetworkSource, Tracker } from './tracker'

const objects = /* @__PURE__ */ createObjectAccess()
let tracker: Tracker | undefined

interface NetworkRegistry {
  wait(id: 'network'): Promise<NetworkSource>
}

/**
 * Prefetch panel: what the page prefetched, how much of it was used, and which links are
 * covered.
 *
 * - Prefetches: every `<link rel>` of `prefetch`, `preload`, `modulepreload`, `prerender`,
 *   `dns-prefetch` and `preconnect`, every `<script type="speculationrules">`, and every
 *   `fetch` with a prefetch header (`Purpose`, `Next-Router-Prefetch` and alike), with its
 *   size, duration and whether it was used. Failed and repeated prefetches, and preloads
 *   not used within three seconds of loading, carry a warning. Speculation rules show their
 *   eagerness, and invalid ones what is wrong with them.
 * - Links: the same-origin links of the page and whether each is prefetched, prefetched and
 *   visited, matched by a speculation rule, touched, or none of these. Tapping one reveals
 *   it in the Elements panel.
 * - An overlay that outlines the links on the page in the color of their status. Whether it
 *   is on is remembered.
 *
 * Prefetches and visited pages are kept in `sessionStorage` under `hinano:prefetch:`, so a
 * page prefetched on one page counts as used once the tab shows it, after a full
 * navigation as well as after `pushState`. Nothing on the page is patched.
 *
 * @remarks
 * Sizes of cross-origin responses are hidden unless the server sends `Timing-Allow-Origin`.
 * Safari ignores `rel=prefetch`. Browsers do not tell a page which speculation rules they
 * acted on, and rules sent in a `Speculation-Rules` header cannot be seen at all. Whether a
 * `modulepreload` was used shows only when a script tag loads it. `fetch` prefetches are
 * read from the Network panel and revealing a link needs the Elements panel. Links inside
 * shadow roots are not listed. To recognize use after a full navigation the plugin has to
 * load on the next page too.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { prefetchPlugin } from '@hinano/devtools/prefetch'
 *
 * init({ plugins: [prefetchPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="prefetch"></script>
 */
export const prefetchPlugin = definePlugin({
  id: 'prefetch',
  name: 'Prefetch',
  agent: objects.domain,
  setup(context) {
    const created = createTracker(window)
    tracker = created
    let disposed = false
    // The service is declared by the Network plugin, which this package does not depend on.
    const services = context.services as unknown as NetworkRegistry
    void services.wait('network').then((network) => {
      if (!disposed) created.connect(network)
    })
    if (context.storage.get<unknown>('overlay', false) === true) created.setOverlay(true)
    return () => {
      disposed = true
      created.dispose()
      if (tracker === created) tracker = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <PrefetchPanel context={context} tracker={tracker!} objects={objects} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default prefetchPlugin
