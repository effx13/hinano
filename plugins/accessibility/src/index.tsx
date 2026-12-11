import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { loadAxe, runAudit } from './axe'
import { objects } from './page'
import { AccessibilityPanel } from './panel'
import css from './styles.css?inline'

const scanPage = async () => runAudit(await loadAxe(), document)

/**
 * Accessibility panel: scans the page with axe-core for WCAG 2.2 A and AA problems and best
 * practices, when the panel is first opened and whenever you press Run.
 *
 * - Issues: failing rules, worst impact first, with the failing elements and how to fix them.
 *   Tapping an element highlights it on the page; Reveal opens it in the Elements panel.
 * - Needs review: what axe-core could not decide and a person has to check.
 * - Outline: the page's headings and landmarks, its tab stops with their role and accessible
 *   name, and an overlay that numbers them on the page.
 *
 * Copy report puts the results on the clipboard as Markdown. The tab's badge shows how many elements fail.
 *
 * @remarks
 * The scan runs on the page's main thread, so a large page freezes briefly. It covers the
 * top document and its open shadow roots; the contents of iframes and closed shadow roots are
 * not checked, and no stylesheet or media file is fetched. Automatic checks find only part of
 * a page's accessibility problems.
 *
 * The panel uses its own copy of axe-core (MPL-2.0). It does not set `window.axe`, and an
 * axe-core the page loaded keeps working, even during a scan. Highlighting and revealing need
 * the Elements panel. The tab order overlay is worked out from the DOM and numbers at most 300
 * elements.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { accessibilityPlugin } from '@hinano/devtools/accessibility'
 *
 * init({ plugins: [accessibilityPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="accessibility"></script>
 */
export const accessibilityPlugin = definePlugin({
  id: 'accessibility',
  name: 'Accessibility',
  agent: objects,
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <AccessibilityPanel context={context} scan={scanPage} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default accessibilityPlugin
