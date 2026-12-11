import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createRendering } from './controller'
import type { Rendering } from './controller'
import { RenderingPanel } from './panel'
import css from './styles.css?inline'

let rendering: Rendering | undefined

/**
 * Rendering panel, like the one in Chrome's drawer:
 *
 * - Show touches: a circle under each finger, pen or pressed mouse button, drawn in a
 *   click-through layer above the page. It only listens, passively, so page events are
 *   untouched.
 * - Layout shift regions: flashes the areas that moved in each `layout-shift` entry, where
 *   the browser reports them (Chromium).
 * - Outline all elements, colored by depth.
 * - Emulate a CSS media type (`print` or `screen`) and `prefers-color-scheme`,
 *   `forced-colors`, `prefers-contrast`, `prefers-reduced-motion` and
 *   `prefers-reduced-transparency`: matching `@media` rules in same-origin stylesheets are
 *   rewritten and `matchMedia` answers accordingly, firing `change` on lists created through
 *   it. Stylesheets added later are covered too. On pages with `color-scheme: light dark`, the
 *   emulated scheme also decides `light-dark()` values and default colors.
 * - Emulate vision deficiencies: blurred vision, reduced contrast and color blindness, as a
 *   filter over the whole page, hinano's UI included.
 *
 * Settings are saved in `localStorage` under `hinano:rendering:` and applied again as soon
 * as the plugin loads. Turning a feature off or removing the plugin restores the page.
 *
 * @remarks
 * Cross-origin stylesheets cannot be read, so their rules keep the real preference (the
 * panel counts them). Styles inside shadow roots and rules added with `insertRule` after
 * the scan are not changed, and `MediaQueryList`s the page created before emulation
 * started keep reporting the real value. `forced-colors` only switches the page's own rules;
 * the browser does not replace any colors.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { renderingPlugin } from '@hinano/devtools/rendering'
 *
 * init({ plugins: [renderingPlugin] })
 */
export const renderingPlugin = definePlugin({
  id: 'rendering',
  name: 'Rendering',
  setup(context) {
    const created = createRendering(window, context.ui.nonce)
    rendering = created
    return () => {
      created.dispose()
      if (rendering === created) rendering = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <RenderingPanel rendering={rendering!} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { emulateMedia, MEDIA_KEY, rewriteMedia } from './media'
export type { MediaEmulation, MediaEmulator, MediaRegistry, MediaStats } from './media'

export default renderingPlugin
