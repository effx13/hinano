import type { PluginContext } from '@hinano/plugin-kit'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import type { Collector } from './collector'
import { createCollector } from './collector'
import { PerformancePanel } from './panel'
import css from './styles.css?inline'

const collectors = new WeakMap<PluginContext, Collector>()

/**
 * Performance panel, after Chrome's Performance monitor: live charts of frames per second,
 * JS heap, DOM nodes and long-task blocking time over the last minute, and the page's Web
 * Vitals (LCP, INP, CLS, FCP and TTFB) rated good, needs improvement or poor.
 *
 * Web Vitals and long tasks are observed from the moment the plugin is added, with buffered
 * entries back to page load, so loading the plugin late still reports the page's load
 * metrics. The live charts sample only while the panel is on screen and the page is
 * visible, so the panel costs nothing in the background.
 *
 * @remarks
 * Metrics depend on the browser. The JS heap needs Chromium's `performance.memory`, and
 * CLS and long tasks are Chromium-only. Safari reports FCP and TTFB, and LCP and INP from
 * Safari 26.2. Firefox reports all but CLS and long tasks. Missing metrics are hidden from
 * the monitor or marked as not supported.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { performancePlugin } from '@hinano/plugin-performance'
 *
 * init({ plugins: [performancePlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools/dist/hinano.js" data-plugins="performance"></script>
 */
export const performancePlugin = definePlugin({
  id: 'performance',
  name: 'Performance',
  setup(context) {
    const collector = createCollector()
    collectors.set(context, collector)
    return () => {
      collectors.delete(context)
      collector.dispose()
    }
  },
  render(container, context) {
    const owned = collectors.get(context) ? undefined : createCollector()
    const collector = owned ?? collectors.get(context)!
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <PerformancePanel context={context} collector={collector} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
      owned?.dispose()
    }
  },
})

export { createCollector } from './collector'
export type { Collector, LongTasks } from './collector'
export { createSampler } from './sampler'
export type { Sampler } from './sampler'
export { pushSample, sparkline } from './sparkline'
export { addInteraction, createCls, inp, MAX_INTERACTIONS, rate, THRESHOLDS } from './vitals'
export type { Interaction, LayoutShift, Rating, VitalName } from './vitals'

export default performancePlugin
