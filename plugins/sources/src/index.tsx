import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import { sourcesDomain } from './agent'
import type { SourceLocation } from './file-view'

declare module '@hinano/plugin-kit' {
  interface HinanoCommands {
    /**
     * Opens a file in the Sources panel, with "Find in file" set to `text` and stopped at the
     * occurrence at `offset`.
     *
     * Registered by {@link sourcesPlugin} during `setup`. Nothing is selected when no listed
     * file has that id.
     *
     * @param id - Id of a file from `Page.getResourceTree`, such as `url:https://example.com/app.js`.
     * @param text - Text to find.
     * @param offset - Where the occurrence to stop at starts, in UTF-16 code units from the start of
     * the file.
     *
     * @example
     * await context.commands.execute('sources.open', `url:${script.src}`, 'fetch(', 1024)
     */
    'sources.open': (id: string, text: string, offset: number) => void
  }
}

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
 * The plugin installs {@link sourcesDomain} in the page agent and registers the `sources.open`
 * command. The file list is read when the tab is first shown and again each time it becomes visible. Below 600 px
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
  const location = createSignal<SourceLocation>()

  return definePlugin({
    id: 'sources',
    name: 'Sources',
    order: 50,
    agent: sourcesDomain,

    setup: ({ commands, ui }) =>
      commands.register('sources.open', (id, text, offset) => {
        location[1]({ id, text, offset })
        ui.show('sources')
      }),

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context, location)),
  })
}

export { sourcesDomain, MAX_CONTENT } from './agent'
export { prettyPrint } from './pretty'

export default sourcesPlugin
