import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { ThreePanel } from './panel'
import css from './styles.css?inline'

/**
 * three.js panel: the scene graph of every scene on the page, each object's transform,
 * visibility, geometry and materials (editable), and each renderer's draw calls, triangles
 * and GPU memory.
 *
 * three.js announces scenes and renderers to `window.__THREE_DEVTOOLS__` as it creates
 * them, which the `three` early hook collects, so no change to the app is needed. Values
 * refresh once a second while the panel is visible; edits apply right away and show on
 * the app's next frame.
 *
 * @remarks
 * hinano has to run before three.js is evaluated: the script tag first in `<head>`, the
 * bundler plugin, or `installHooks()` from `@hinano/devtools/hooks` at the top of the entry. Scenes
 * created earlier are not found.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { threePlugin } from '@hinano/devtools/three'
 *
 * init({ plugins: [threePlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="three"></script>
 */
export const threePlugin = definePlugin({
  id: 'three',
  name: 'Three.js',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <ThreePanel context={context} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { countObjects, flatten, geometryStats } from './scene'
export type { Object3D, Renderer, Row } from './scene'

export default threePlugin
