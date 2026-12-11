import type { VueHookHandle } from '@hinano/hooks'
import { inspectorPlugin } from '@hinano/inspector'
import { vueAdapter } from './adapter'

/**
 * Vue 3 panel: the component tree of every mounted app with props, setup state, data,
 * computed values and attrs, editable in place, plus the app's Pinia stores and current
 * route. Tap the pick button and then the page to jump to the component under your finger.
 *
 * @remarks
 * In development builds hinano receives Vue's devtools events through the `vue` early hook
 * (`window.__VUE_DEVTOOLS_GLOBAL_HOOK__`), so the tree updates as components change and
 * picking is exact. That needs hinano to run before Vue: the script tag first in `<head>`,
 * the bundler plugin, or `installHooks()` at the top of the entry. When Vue loaded first,
 * the hook still connects if it installs within Vue's 3 second grace period.
 *
 * Production builds do not talk to devtools; their apps are found by scanning the page for
 * mounted containers, and the tree refreshes once a second while the panel is visible.
 * With the official Vue DevTools extension installed, the hook steps aside.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { vuePlugin } from '@hinano/devtools/vue'
 *
 * init({ plugins: [vuePlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="vue"></script>
 */
export const vuePlugin = inspectorPlugin({
  id: 'vue',
  name: 'Vue',
  adapter: (context) => vueAdapter(context.hook<VueHookHandle>('vue')),
})

export { componentName, componentsIn, elementsOf, vueAdapter } from './adapter'
export type { App, Instance, VNode } from './adapter'

export default vuePlugin
