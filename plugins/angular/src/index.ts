import { inspectorPlugin } from '@hinano/inspector'
import { angularAdapter } from './adapter'

/**
 * Angular panel: the component tree with inputs, properties and signals, editable in place
 * (change detection runs after each edit), plus outputs and the directives on each host
 * element. Tap the pick button and then the page to jump to a component.
 *
 * @remarks
 * It uses the debugging API Angular adds to `window.ng` in development mode, so it works
 * with any Angular 12+ app served by `ng serve` and needs no setup or load order. Production
 * builds remove that API and show an empty panel.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { angularPlugin } from '@hinano/devtools/angular'
 *
 * init({ plugins: [angularPlugin] })
 */
export const angularPlugin = inspectorPlugin({
  id: 'angular',
  name: 'Angular',
  adapter: () => angularAdapter(),
})

export { angularAdapter, componentName, selectorOf } from './adapter'
export type { AngularDebug } from './adapter'

export default angularPlugin
