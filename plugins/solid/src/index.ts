import type { SolidHookHandle } from '@hinano/hooks'
import { inspectorPlugin } from '@hinano/inspector'
import { solidAdapter } from './adapter'

/**
 * Solid panel: the owner tree of components with their props, signals (editable), stores
 * and memos. Tap the pick button and then the page to jump to a component.
 *
 * @remarks
 * Solid keeps its owner graph only in development builds and exposes it through the `DEV`
 * export of the app's own `solid-js`, which hinano cannot reach by itself. Connect it from the
 * app with `@hinano/solid`: render `<HinanoDevtools />`, or call `attachSolid()` before
 * `render()` when hinano comes from the script tag or the bundler plugin. Both are dropped
 * from production builds.
 *
 * Signals and stores are named after their `name` option, or listed by position.
 *
 * @example
 * import { attachSolid } from '@hinano/solid'
 *
 * attachSolid()
 * render(() => <App />, document.getElementById('root')!)
 */
export const solidPlugin = inspectorPlugin({
  id: 'solid',
  name: 'Solid',
  adapter: (context) => solidAdapter(context.hook<SolidHookHandle>('solid')),
})

export { componentName, componentsUnder, elementsOf, solidAdapter } from './adapter'

export default solidPlugin
