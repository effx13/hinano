import type { InitOptions } from '@hinano/devtools'
import { defineComponent, onBeforeUnmount, onMounted } from 'vue'
import type { App, PropType } from 'vue'

/** Options for {@link HinanoDevtools} and {@link HinanoPlugin}. Read once, by the first one to start. */
export type HinanoVueOptions = Omit<InitOptions, 'agent'>

function start(options: HinanoVueOptions): () => void {
  let release: (() => void) | undefined
  let cancelled = false
  void import('@hinano/devtools').then((devtools) => {
    if (!cancelled) release = devtools.mount(options)
  })
  return () => {
    cancelled = true
    release?.()
  }
}

/**
 * Starts hinano when it mounts and stops it when the last mounted instance unmounts. Renders
 * nothing itself; the devtools live in their own element outside the app.
 *
 * It takes every option of `init` from `@hinano/devtools` except `agent` as a prop. Props are
 * read once, when the first instance mounts.
 *
 * @example
 * ```vue
 * <script setup>
 * import { HinanoDevtools } from '@hinano/vue'
 * </script>
 *
 * <template>
 *   <RouterView />
 *   <HinanoDevtools theme="dark" :default-open="true" />
 * </template>
 * ```
 */
export const HinanoDevtools = /*#__PURE__*/ defineComponent({
  name: 'HinanoDevtools',
  props: {
    /** Opens the panel right away instead of showing only the launcher button. */
    defaultOpen: { type: Boolean, default: undefined },
    /** Default theme, used until the user picks one in Settings. The user's choice wins. */
    theme: { type: String as PropType<HinanoVueOptions['theme']>, default: undefined },
    /** Extra plugins to add, for example your own or `@hinano/devtools/*` integrations. */
    plugins: { type: Array as PropType<HinanoVueOptions['plugins']>, default: undefined },
    /** CSP nonce for the scripts and styles hinano adds. */
    nonce: { type: String, default: undefined },
    /** Element the devtools host element is appended to. Defaults to `<html>`. */
    container: { type: Object as PropType<HinanoVueOptions['container']>, default: undefined },
    /** Set to `false` to skip installing the early framework hooks. */
    hooks: { type: Boolean, default: undefined },
    /** Set to `false` to start without the default panels, with only `plugins`. */
    defaults: { type: Boolean, default: undefined },
    /** Bundled plugins that can be loaded later by id and are listed in Settings. */
    manifests: { type: Array as PropType<HinanoVueOptions['manifests']>, default: undefined },
    /** Base URL, ending with a slash, that the `manifests` files are served from. */
    pluginBaseUrl: { type: String, default: undefined },
  },
  setup(props) {
    let stop: (() => void) | undefined
    onMounted(() => {
      const options: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(props)) {
        if (value !== undefined) options[key] = value
      }
      stop = start(options as HinanoVueOptions)
    })
    onBeforeUnmount(() => stop?.())
    return () => null
  },
})

/**
 * Vue plugin that starts hinano with the app and stops it when the app unmounts, as an
 * alternative to placing {@link HinanoDevtools} in a template. Does nothing during server
 * rendering.
 *
 * @example
 * createApp(App).use(HinanoPlugin, { theme: 'dark' }).mount('#app')
 */
export const HinanoPlugin = {
  install(app: App, options: HinanoVueOptions = {}): void {
    if (typeof window === 'undefined') return
    const stop = start(options)
    app.onUnmount?.(stop)
  },
}
