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
 * - Emulate `prefers-color-scheme` and `prefers-reduced-motion`: matching `@media` rules in
 *   same-origin stylesheets are rewritten and `matchMedia` answers accordingly, firing
 *   `change` on lists created through it. Stylesheets added later are covered too.
 *
 * Settings are saved in `localStorage` under `hinano:rendering:` and applied again as soon
 * as the plugin loads. Turning a feature off or removing the plugin restores the page.
 *
 * @remarks
 * Cross-origin stylesheets cannot be read, so their rules keep the real preference (the
 * panel counts them). Styles inside shadow roots and rules added with `insertRule` after
 * the scan are not changed, and `MediaQueryList`s the page created before emulation
 * started keep reporting the real value.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { renderingPlugin } from '@hinano/plugin-rendering'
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
