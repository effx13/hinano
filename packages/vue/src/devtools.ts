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

export const HinanoDevtools = /*#__PURE__*/ defineComponent({
  name: 'HinanoDevtools',
  props: {
    /** Opens the panel right away instead of showing only the launcher button. */
    defaultOpen: { type: Boolean, default: undefined },
    /** Initial theme; a theme picked in Settings takes precedence. */
    theme: { type: String as PropType<HinanoVueOptions['theme']>, default: undefined },
    /** Extra plugins to add, for example your own or `@hinano/plugin-*` integrations. */
    plugins: { type: Array as PropType<HinanoVueOptions['plugins']>, default: undefined },
    /** CSP nonce for the scripts and styles hinano adds. */
    nonce: { type: String, default: undefined },
  },
  setup(props) {
    let stop: (() => void) | undefined
    onMounted(() => {
      const options: HinanoVueOptions = {}
      if (props.defaultOpen !== undefined) options.defaultOpen = props.defaultOpen
      if (props.theme) options.theme = props.theme
      if (props.plugins) options.plugins = props.plugins
      if (props.nonce) options.nonce = props.nonce
      stop = start(options)
    })
    onBeforeUnmount(() => stop?.())
    return () => null
  },
})

export const HinanoPlugin = {
  install(app: App, options: HinanoVueOptions = {}): void {
    if (typeof window === 'undefined') return
    const stop = start(options)
    app.onUnmount?.(stop)
  },
}
