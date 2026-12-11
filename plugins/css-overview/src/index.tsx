import { createObjectAccess } from '@hinano/agent'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { CssOverviewPanel } from './panel'
import css from './styles.css?inline'

const objects = /* @__PURE__ */ createObjectAccess()

/**
 * CSS overview and CSS coverage in one panel, like Chrome's two tools.
 *
 * **Overview** captures the page on demand: counts of elements, stylesheets and selectors,
 * the colors in use, text with too little contrast for WCAG AA or AAA, fonts, declarations
 * that have no effect, and media queries. Tapping a value lists its elements; tapping an
 * element highlights it on the page or reveals it in the Elements panel. The capture runs in
 * short slices, so the page stays responsive, and can be cancelled.
 *
 * **Coverage** records which style rules the page uses. Rules count as used once their
 * selector matches an element and their media queries match, and stay used, so open the
 * menus and dialogs you want to count while it records. Unused rules can be listed and copied.
 *
 * @remarks
 * Open shadow roots are included; iframes and closed shadow roots are not. Cross-origin
 * stylesheets without CORS cannot be read and are listed as such.
 *
 * Contrast is computed from colors alone. Text over a background image, a partly transparent
 * or blended element, or outside the box that paints its background is skipped and counted.
 * Overlapping siblings and pseudo-elements are not seen.
 *
 * Coverage ignores pseudo-classes such as `:hover` and pseudo-elements, and does not evaluate
 * `@container`. Sizes are those of the parsed rules, so they differ from the file's. Classes
 * that come and go within a few milliseconds may be missed. JavaScript coverage is not
 * possible from inside a page.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { cssOverviewPlugin } from '@hinano/devtools/css-overview'
 *
 * init({ plugins: [cssOverviewPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="css-overview"></script>
 */
export const cssOverviewPlugin = definePlugin({
  id: 'css-overview',
  name: 'CSS overview',
  agent: objects.domain,
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <CssOverviewPanel context={context} objects={objects} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { createCoverage, rulesToCss } from './coverage'
export type { Coverage, CoverageRule, CoverageSheet } from './coverage'
export { scanOverview } from './overview'
export type { Bucket, ContrastIssue, FontUse, MediaUse, Overview, Progress } from './overview'
export { runSliced } from './slice'
export type { SliceOptions } from './slice'

export default cssOverviewPlugin
