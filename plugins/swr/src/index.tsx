import type { SwrHookHandle } from '@hinano/hooks'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createMonitor } from './monitor'
import type { SwrMonitor } from './monitor'
import { SwrPanel } from './panel'
import css from './styles.css?inline'

let monitor: SwrMonitor | undefined

/**
 * SWR panel: every key in the cache with its state, data and error, the requests each key
 * made, and buttons to revalidate or delete it. When the app uses several cache providers,
 * a picker switches between them.
 *
 * Requests are recorded from the moment the plugin loads, also while its tab is closed.
 *
 * @remarks
 * It finds caches through the `swr` early hook, a middleware SWR reads when it is imported,
 * so hinano has to run before SWR: the script tag first in `<head>`, the bundler plugin, or
 * `installHooks()` from `@hinano/devtools/hooks` at the top of the entry. It needs SWR 2, and a cache
 * shows up once a component has used it.
 *
 * While the plugin is loaded, `set` and `delete` of each cache are followed on the instance;
 * removing the plugin restores them.
 *
 * Revalidating refetches through a mounted hook, so a key no component uses keeps its data.
 * Deleting runs `mutate(key, undefined)`: mounted hooks fetch the key again at once.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { swrPlugin } from '@hinano/devtools/swr'
 *
 * init({ plugins: [swrPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="swr"></script>
 */
export const swrPlugin = definePlugin({
  id: 'swr',
  name: 'SWR',
  setup(context) {
    const hook = context.hook<SwrHookHandle>('swr')
    if (!hook) return
    const created = createMonitor(hook)
    monitor = created
    return () => {
      created.dispose()
      if (monitor === created) monitor = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <SwrPanel context={context} monitor={monitor} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default swrPlugin
