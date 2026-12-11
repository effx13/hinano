import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { FormPanel } from './panel'
import css from './styles.css?inline'

/**
 * TanStack Form panel: every form on the page with its values, status, fields and
 * submissions. Each field shows its value, errors and whether it is touched, dirty or
 * validating. A form can be reset, or submitted even while `canSubmit` is false.
 *
 * It listens to the events that TanStack Form v1 sends to TanStack Devtools, so it works with
 * every framework adapter and needs no setup in the app. It can run next to TanStack
 * Devtools.
 *
 * @remarks
 * Forms only send those events in development builds. They look for devtools when the first
 * form mounts and stop after 5 seconds, so hinano has to load before that: the script tag, the
 * bundler plugin, or `installHooks()` from `@hinano/devtools/hooks` at the top of the entry. The
 * `tanstack-form` early hook answers after 3 seconds, which leaves TanStack Devtools time to
 * start first, so nothing is shown until then.
 *
 * A forced submit still runs the validators. Submits that TanStack Form rejects before
 * validating, because `canSubmit` is false, are not reported and so not listed.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { tanstackFormPlugin } from '@hinano/devtools/tanstack-form'
 *
 * init({ plugins: [tanstackFormPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="tanstack-form"></script>
 */
export const tanstackFormPlugin = definePlugin({
  id: 'tanstack-form',
  name: 'TanStack Form',
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <FormPanel context={context} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default tanstackFormPlugin
