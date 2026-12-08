import { createObjectAccess } from '@hinano/agent'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import type { HinanoPlugin, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import type { InspectorAdapter } from './adapter'
import { ComponentInspector } from './panel'
import css from './styles.css?inline'

/** CSS for {@link ComponentInspector}, for panels that render it themselves. */
export const inspectorStyles: string = css

/**
 * Builds a panel plugin around {@link ComponentInspector}: a component tree with
 * tap-to-pick, highlighting, "Show in Elements", and editable details. This is how hinano's
 * Vue, Preact, Svelte, Solid and Angular panels are made.
 *
 * @param options - Plugin id and tab name, and `adapter`, called once each time the panel
 * is rendered with the plugin context, so it can look up early hooks with `context.hook`.
 * @returns A plugin ready for `init({ plugins })` or `hinano.add`. Its `agent` is a domain
 * that only gives the panel access to the agent's object store, to hand elements to the
 * Elements panel and the highlighter.
 *
 * @example
 * ```ts
 * export const widgetsPlugin = inspectorPlugin({
 *   id: 'widgets',
 *   name: 'Widgets',
 *   adapter: () => widgetsAdapter,
 * })
 * ```
 */
export function inspectorPlugin<N extends object>(options: {
  id: string
  name: string
  order?: number
  adapter: (context: PluginContext) => InspectorAdapter<N>
}): HinanoPlugin {
  const objects = createObjectAccess()
  return definePlugin({
    id: options.id,
    name: options.name,
    order: options.order,
    agent: objects.domain,
    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const adapter = options.adapter(context)
      const dispose = render(
        () => <ComponentInspector adapter={adapter} context={context} objects={objects} />,
        container,
      )
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export { ComponentInspector } from './panel'
export type { InspectorAdapter, InspectorSection } from './adapter'
export { flattenTree, pathTo } from './tree'
export type { TreeRow } from './tree'
