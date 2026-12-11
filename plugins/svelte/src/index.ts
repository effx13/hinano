import type { SvelteHookHandle } from '@hinano/hooks'
import { inspectorPlugin } from '@hinano/inspector'
import { svelteAdapter } from './adapter'

/**
 * Svelte panel: the component tree with each component's props and source file. Tap the
 * pick button and then the page to jump to the component that rendered an element.
 *
 * @remarks
 * Svelte 5 development builds tag every element with the component that rendered it, so
 * the tree is rebuilt from the page once a second while the panel is visible and nothing
 * has to be set up. Svelte 5 keeps `$state` in local variables, so only props are shown.
 * Production builds keep no component information.
 *
 * Svelte 3 and 4 development builds announce components with `SvelteRegisterComponent`
 * events, which the `svelte` early hook collects when hinano loads first; their state is
 * listed and editable.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { sveltePlugin } from '@hinano/devtools/svelte'
 *
 * init({ plugins: [sveltePlugin] })
 */
export const sveltePlugin = inspectorPlugin({
  id: 'svelte',
  name: 'Svelte',
  adapter: (context) => svelteAdapter(context.hook<SvelteHookHandle>('svelte')),
})

export { componentName, scan, svelteAdapter } from './adapter'
export type { ComponentContext, SvelteNode } from './adapter'

export default sveltePlugin
