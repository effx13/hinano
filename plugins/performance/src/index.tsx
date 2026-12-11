import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import type { OwnActivity } from './collector'
import type { ObjectStore } from './panel'

const loadPanel = lazy(() => import('./lazy'))

const OWN_EVENTS = [
  'pointerdown',
  'pointerup',
  'pointercancel',
  'click',
  'contextmenu',
  'keydown',
  'keypress',
  'keyup',
  'input',
  'beforeinput',
]
const MAX_OWN_EVENTS = 200

/**
 * Creates the Performance panel, after the live metrics in Chrome's Performance panel: the
 * page's Web Vitals (LCP, INP, CLS, FCP and TTFB) rated good, needs improvement or poor, the
 * subparts of LCP, and a log of interactions and layout shifts whose elements open in the
 * Elements panel. Below them are live charts of frames per second, JS heap, DOM nodes and
 * long-task blocking time over the last minute.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * Nothing is measured until the tab is first opened. Then it starts observing Web Vitals and
 * long tasks with buffered entries back to page load, so the load metrics are reported even
 * when the tab is opened late. The live charts sample only while the panel is on screen and
 * the page is visible; no frame callback or timer runs otherwise. Until then the plugin only
 * notes when hinano's own UI was tapped or typed in, to keep that out of INP.
 *
 * As in Chrome, paints after the page first went to the background do not count towards FCP and
 * LCP, and a page restored from the back/forward cache starts over.
 *
 * @returns A new plugin instance with id `performance`. Create one per hinano instance.
 *
 * @remarks
 * Metrics depend on the browser. The JS heap needs Chromium's `performance.memory`, and
 * CLS and long tasks are Chromium-only. Safari reports FCP and TTFB, and LCP and INP from
 * Safari 26.2. Firefox reports all but CLS and long tasks. Missing metrics are hidden from
 * the monitor or marked as not supported.
 *
 * Browsers only buffer interactions of 104 ms and longer, so INP counts faster ones only from
 * the moment the tab was first opened. Layout shifts, interactions and paints of hinano's own
 * UI are left out of the vitals. Browsers do not say which element a paint inside a shadow
 * root belongs to, so once the devtools window has been open, a largest contentful paint
 * without an element is taken to be hinano's; a page whose largest element sits in its own
 * shadow root can report a smaller LCP then.
 *
 * @example
 * import { init, consolePlugin, performancePlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [consolePlugin(), performancePlugin()] })
 */
export function performancePlugin(): HinanoPlugin {
  const own: OwnActivity & { events: number[]; count: number; store?: ObjectStore } = {
    since: Infinity,
    events: [],
    count: 0,
  }
  const opened = () => {
    own.since = Math.min(own.since, performance.now())
  }
  // Seen from the window, an event inside hinano's shadow root targets its host element.
  const record = (event: Event) => {
    if ((event.target as Element | null)?.localName !== 'hinano-devtools') return
    if (event.type.endsWith('up')) own.count++
    if (own.events.push(event.timeStamp) > MAX_OWN_EVENTS) own.events.shift()
  }

  return definePlugin({
    id: 'performance',
    name: 'Performance',
    order: 55,
    agent: ({ store }: { store: ObjectStore }) => {
      own.store = store
      return { names: [], handlers: {} }
    },

    setup(context) {
      if (context.ui.isOpen()) opened()
      const off = context.events.on('core.open', opened)
      for (const type of OWN_EVENTS) addEventListener(type, record, true)
      return () => {
        off()
        for (const type of OWN_EVENTS) removeEventListener(type, record, true)
      }
    },

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context, own)),
  })
}

export { createCollector } from './collector'
export type { Collector, LogItem, LogName, LongTasks, NodeRef, OwnActivity } from './collector'
export { isOwnNode, isOwnShift, isOwnSource } from './own'
export type { ShiftSources } from './own'
export { createSampler } from './sampler'
export type { Sampler } from './sampler'
export {
  addInteraction,
  createCls,
  inp,
  interactionSubparts,
  lcpSubparts,
  MAX_INTERACTIONS,
  mergeEvent,
  rate,
  THRESHOLDS,
} from './vitals'
export type {
  EventTiming,
  Interaction,
  InteractionTiming,
  LayoutShift,
  LcpResource,
  Rating,
  VitalName,
} from './vitals'

export default performancePlugin
