import { definePlugin, lazy, mountLazy } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { infoDomain } from './agent'

const loadPanel = lazy(() => import('./lazy'))

/**
 * Creates the Info panel: page URL and title, browser and user agent, screen, viewport and
 * device pixel ratio, connection, memory, preferences such as dark mode and reduced motion,
 * and a navigation timing waterfall. "Copy all" copies everything as text for bug reports, and
 * "Reload page" reloads the inspected page.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing noah with `createNoah`.
 *
 * The plugin installs {@link infoDomain} in the page agent and has no `setup` work: the data is
 * read when the tab is first shown and again each time it becomes visible.
 *
 * @returns A new plugin instance with id `info`. Create one per noah instance.
 *
 * @example
 * import { init, infoPlugin } from '@noah/devtools'
 *
 * init({ defaults: false, plugins: [infoPlugin()] })
 *
 * @see {@link collectPageInfo} for the fields that are shown.
 */
export function infoPlugin(): NoahPlugin {
  return definePlugin({
    id: 'info',
    name: 'Info',
    order: 60,
    agent: infoDomain,

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
  })
}

export { collectPageInfo, infoDomain, navigationPhases } from './agent'

export default infoPlugin
