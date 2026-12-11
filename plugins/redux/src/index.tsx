import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { ReduxPanel } from './panel'
import css from './styles.css?inline'

/**
 * Redux panel: every action a store records, the state after it, what changed, and time
 * travel back to any earlier state. It also dispatches actions typed as JSON.
 *
 * It works by standing in for the Redux DevTools browser extension, so anything that talks
 * to the extension shows up: Redux Toolkit's `configureStore` (on by default), plain Redux
 * with `window.__REDUX_DEVTOOLS_EXTENSION__()` or `__REDUX_DEVTOOLS_EXTENSION_COMPOSE__`,
 * Zustand's `devtools` middleware, and others built on `connect()`.
 *
 * @remarks
 * The stand-in is the `redux` early hook, so hinano has to run before the store is created:
 * the script tag first in `<head>`, the bundler plugin, or `installHooks()` from
 * `@hinano/devtools/hooks` at the top of the entry. When the real extension is installed, the hook
 * steps aside and the extension gets the stores instead.
 *
 * Time travel replaces the store's state without recording a new action. `connect()`
 * users such as Zustand receive the state as JSON, as with the extension.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { reduxPlugin } from '@hinano/devtools/redux'
 *
 * init({ plugins: [reduxPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="redux"></script>
 */
export const reduxPlugin = definePlugin({
  id: 'redux',
  name: 'Redux',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <ReduxPanel context={context} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { diff, preview } from './diff'
export type { Change } from './diff'

export default reduxPlugin
