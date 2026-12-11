import { createObjectAccess } from '@hinano/agent'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { SearchPanel } from './panel'
import css from './styles.css?inline'

const objects = createObjectAccess()

/**
 * Search panel: finds text in the page's live HTML, its inline and external scripts and
 * stylesheets, and the requests and response bodies the Network panel recorded, like Search in
 * Chrome DevTools.
 *
 * Searches can match case, use a regular expression, and be limited to one kind of file.
 * `file:name` in the query searches only files whose URL contains `name`, and `-file:name` leaves
 * those out.
 * Results are grouped by file. Tapping one opens the element in Elements, the file in Sources or
 * the request in Network, or the surrounding lines in the panel itself when the matching panel
 * cannot show it.
 *
 * @remarks
 * External files are fetched on the first search, from the HTTP cache where possible, and do not
 * appear in the Network panel. Files on other origins that do not allow it (CORS) are listed as
 * not searched. Only response bodies of `fetch` and `XMLHttpRequest` that hinano recorded are
 * searched, at most 1 MB each. Shadow roots and source maps are not searched.
 *
 * A match never spans lines. Each file keeps its first 1,000 matches, and a search stops at
 * 20,000.
 *
 * Regular expressions run in a worker that is stopped after four seconds. On pages whose Content
 * Security Policy blocks workers from `blob:` URLs, they run in the page: patterns that repeat a
 * group which itself repeats are refused, and matches crossing a multiple of 10,000 characters in
 * a line are missed.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { searchPlugin } from '@hinano/devtools/search'
 *
 * init({ plugins: [searchPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="search"></script>
 */
export const searchPlugin = definePlugin({
  id: 'search',
  name: 'Search',
  agent: objects.domain,
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <SearchPanel context={context} objects={objects} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default searchPlugin
