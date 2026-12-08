import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { sourcesDomain } from './agent'

const loadPanel = lazy(() => import('./lazy'))

/**
 * Creates the Sources panel: the page's scripts, stylesheets, images and other files grouped by
 * origin, with a filter, a type picker, and a read-only viewer with syntax highlighting,
 * pretty-printing for JavaScript, CSS and JSON, image preview, and copy. Inline `<script>` and
 * `<style>` blocks and the HTML document are listed too.
 *
 * Snippets, saved in `localStorage` under `hinano:snippets`, run in the page, log to the Console
 * and can be benchmarked.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * The plugin installs {@link sourcesDomain} in the page agent and has no `setup` work: the file
 * list is read when the tab is first shown and again each time it becomes visible. Below 600 px
 * of width the list and the viewer take turns instead of sitting side by side.
 *
 * @remarks
 * File contents are fetched again from the page, so files on other origins without CORS
 * headers cannot be shown, and responses that changed since the page loaded show the new
 * version. Contents are cut at {@link MAX_CONTENT} characters.
 *
 * @returns A new plugin instance with id `sources`. Create one per hinano instance.
 *
 * @example
 * import { init, sourcesPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [sourcesPlugin()] })
 */
export function sourcesPlugin(): HinanoPlugin {
  return definePlugin({
    id: 'sources',
    name: 'Sources',
    order: 50,
    agent: sourcesDomain,

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
  })
}

export { sourcesDomain, MAX_CONTENT } from './agent'
export { prettyPrint } from './pretty'

export default sourcesPlugin
