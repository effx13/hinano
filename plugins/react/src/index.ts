import { definePlugin } from '@hinano/plugin-kit'
import { renderPanel } from './panel'

/**
 * The official React DevTools (Components and Profiler tabs) as a hinano panel, so React apps can
 * be inspected on a phone without the browser extension or a desktop connection.
 *
 * Unlike the other plugins this is a ready-made plugin object, not a factory: pass it as is.
 * It has no `setup`; nothing happens until the React tab is first opened, when the DevTools
 * frontend starts in an isolated frame and the DevTools backend attaches to the page. The panel
 * follows hinano's theme and shows a notice instead of the tree when it cannot connect.
 *
 * In the script-tag build it ships as a lazy bundled integration with id `react`: load it with
 * `Hinano.init().load('react')`, with `data-plugins="react"` on the hinano script tag, or from the
 * Integrations list in Settings, where it is marked as detected once React loads.
 *
 * @remarks
 * React only talks to DevTools through `window.__REACT_DEVTOOLS_GLOBAL_HOOK__`, which must exist
 * before React (`react-dom`) is evaluated. hinano's early hooks install a lightweight stand-in that
 * records renderers and roots until this plugin upgrades it to the real hook, so:
 * - with the script tag, put hinano first in `<head>` and do not set `data-hooks="false"`;
 * - from npm, call `init()` (or `installEarlyHooks()`) in a module that is imported before
 *   any module that imports React. ES imports are hoisted, so calling `init()` below
 *   `import App from './App'` in the same file is too late.
 *
 * If React started first, the panel offers to reload the page. If the React DevTools browser
 * extension is already connected, it asks before taking over. On pages with a Content Security
 * Policy the frame needs the nonce from the hinano script tag, otherwise the panel reports that
 * it was blocked.
 *
 * @example
 * Put this in its own module, such as `hinano.ts`, and make `import './hinano'` the first line of
 * the app entry:
 * ```ts
 * import { init } from '@hinano/devtools'
 * import { reactPlugin } from '@hinano/devtools/react'
 *
 * init({ plugins: [reactPlugin] })
 * ```
 *
 * @example
 * With the script tag, first in `<head>`:
 * ```html
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="react"></script>
 * ```
 *
 * @see {@link https://react.dev/learn/react-developer-tools | React Developer Tools}
 */
export const reactPlugin = definePlugin({
  id: 'react',
  name: 'React',
  render: renderPanel,
})

export default reactPlugin
