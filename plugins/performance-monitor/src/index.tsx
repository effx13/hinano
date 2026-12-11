import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import type { Controller } from './controller'
import { createController } from './controller'
import { MonitorPanel } from './panel'
import css from './styles.css?inline'

let controller: Controller | undefined

/**
 * Performance monitor panel, like the one in Chrome's drawer: live graphs of the last two
 * minutes with the current and largest value of each. Frame rate, main-thread load, JS
 * heap, DOM elements and finished requests are on by default; download rate, layout shifts
 * and document frames can be switched on. Each graph is labelled with its scale.
 *
 * "Show on page when closed" keeps a small frame rate and main-thread graph in a corner of
 * the page while hinano is closed. It lets taps through and is remembered across reloads.
 *
 * Samples are taken once a second, only while the panel or the corner graph is on screen
 * and the page is visible. Times it was stopped show as gaps. With
 * `prefers-reduced-motion`, the graphs are redrawn every five seconds.
 *
 * @remarks
 * Main-thread load counts tasks over 50 ms, so many short tasks can keep the thread busy
 * and still read 0%. Browsers without the Long Tasks API (Safari and Firefox) get an
 * estimate from how late timers fire. JS heap and layout shifts are Chromium-only, and
 * metrics the browser does not report say so. As in CLS, shifts within 500 ms of user input do
 * not count.
 *
 * A request and its bytes count in the second it finishes. The bytes of cross-origin
 * responses without `Timing-Allow-Origin` and of cached ones are 0. DOM elements include
 * open shadow roots, whose count is refreshed every five seconds, and leave out hinano's
 * own. Counting frames needs a callback on every frame, which keeps the browser rendering
 * while the monitor runs.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { performanceMonitorPlugin } from '@hinano/devtools/performance-monitor'
 *
 * init({ plugins: [performanceMonitorPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="performance-monitor"></script>
 */
export const performanceMonitorPlugin = definePlugin({
  id: 'performance-monitor',
  name: 'Performance monitor',
  setup(context) {
    const created = createController(window, context)
    controller = created
    return () => {
      created.dispose()
      if (controller === created) controller = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <MonitorPanel controller={controller!} context={context} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default performanceMonitorPlugin
