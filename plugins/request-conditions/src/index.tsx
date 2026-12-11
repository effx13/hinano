import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createConditions } from './controller'
import type { Conditions } from './controller'
import { requestLogDomain } from './log'
import { RequestConditionsPanel } from './panel'
import css from './styles.css?inline'

let conditions: Conditions | undefined

/**
 * Request conditions panel, like Chrome's Network conditions and Request conditions:
 *
 * - Throttling: Fast 4G, Slow 4G, 3G, Offline, or your own latency, speeds and failure rate.
 * - Rules: block, throttle, delay, fail or mock requests by URL and method. The first enabled rule that
 *   matches applies, and each rule counts the requests it applied to.
 *   A pattern is text to find in the URL, where `*` matches anything, or a URL Pattern with a
 *   protocol such as `*://*.example.com/*`. A rule's throttling replaces the one above, so
 *   "No throttling" spares the requests it matches.
 * - `navigator.userAgent` as page scripts read it. `navigator.userAgentData` is hidden while it
 *   is overridden.
 *
 * Settings are saved in `localStorage` under `hinano:plugin:request-conditions:` and apply again as
 * soon as the plugin loads. The tab has a badge while anything is in effect. Removing the
 * plugin restores the page; responses already being held back still arrive.
 *
 * @remarks
 * Only `fetch` and asynchronous `XMLHttpRequest` calls made by the page can be changed.
 * Navigations, images, scripts and stylesheets loaded by HTML or CSS, requests made inside
 * workers, synchronous `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon` are not.
 *
 * Throttled requests are sent right away and the response is held back, so the server sees
 * them at full speed, and the Network panel shows the real timing of a throttled `fetch`.
 * Blocked and mocked requests are never sent. The Network panel lists them without request
 * headers or the response body, and cross-origin checks do not apply to them. Upload speed
 * applies to bodies of known size (not `FormData`, streams or `Request` objects). The user
 * agent sent to servers does not change. An `XMLHttpRequest` is slowed down only if it was created
 * while conditions were on.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { requestConditionsPlugin } from '@hinano/devtools/request-conditions'
 *
 * init({ plugins: [requestConditionsPlugin] })
 */
export const requestConditionsPlugin = definePlugin({
  id: 'request-conditions',
  name: 'Request conditions',
  agent: requestLogDomain,
  setup(context) {
    const created = createConditions(window, context.storage, (names) =>
      context.ui.setBadge(names.length ? 'On' : undefined),
    )
    conditions = created
    return () => {
      created.dispose()
      if (conditions === created) conditions = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <RequestConditionsPanel conditions={conditions!} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default requestConditionsPlugin
