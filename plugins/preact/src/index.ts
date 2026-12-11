import type { PreactHookHandle } from '@hinano/hooks'
import { inspectorPlugin } from '@hinano/inspector'
import { preactAdapter } from './adapter'

/**
 * Preact panel: the component tree with props, class state and hook values (state hooks
 * are editable), for Preact 10 and 11. Tap the pick button and then the page to jump to a
 * component.
 *
 * @remarks
 * Roots are found by scanning the page for containers Preact rendered into, so it works
 * on any build. Importing `preact/debug` (or `preact/devtools`) in development connects
 * Preact to the `preact` early hook, which updates the tree after every render instead of
 * once a second. With the Preact DevTools extension installed, the hook steps aside.
 *
 * Hooks have no names at runtime, so they are listed by position (`#0`, `#1`, ...) in the
 * order the component calls them.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { preactPlugin } from '@hinano/devtools/preact'
 *
 * init({ plugins: [preactPlugin] })
 */
export const preactPlugin = inspectorPlugin({
  id: 'preact',
  name: 'Preact',
  adapter: (context) => preactAdapter(context.hook<PreactHookHandle>('preact')),
})

export { componentName, componentsIn, elementsOf, hookSections, preactAdapter } from './adapter'
export type { Component, VNode } from './adapter'

export default preactPlugin
