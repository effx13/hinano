import type { InitOptions } from '@noah/devtools'
import { defineComponent, onBeforeUnmount, onMounted } from 'vue'
import type { App, PropType } from 'vue'

/** Options for {@link NoahDevtools} and {@link NoahPlugin}. Read once, by the first one to start. */
export type NoahVueOptions = Omit<InitOptions, 'agent'>

function start(options: NoahVueOptions): () => void {
  let release: (() => void) | undefined
  let cancelled = false
  void import('@noah/devtools').then((devtools) => {
    if (!cancelled) release = devtools.mount(options)
  })
  return () => {
    cancelled = true
    release?.()
  }
}

export const NoahDevtools = /*#__PURE__*/ defineComponent({
  name: 'NoahDevtools',
  props: {
    /** Opens the panel right away instead of showing only the launcher button. */
    defaultOpen: { type: Boolean, default: undefined },
    /** Initial theme; a theme picked in Settings takes precedence. */
    theme: { type: String as PropType<NoahVueOptions['theme']>, default: undefined },
    /** Extra plugins to add, for example your own or `@noah/plugin-*` integrations. */
    plugins: { type: Array as PropType<NoahVueOptions['plugins']>, default: undefined },
    /** CSP nonce for the scripts and styles noah adds. */
    nonce: { type: String, default: undefined },
  },
  setup(props) {
    let stop: (() => void) | undefined
    onMounted(() => {
      const options: NoahVueOptions = {}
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

export const NoahPlugin = {
  install(app: App, options: NoahVueOptions = {}): void {
    if (typeof window === 'undefined') return
    const stop = start(options)
    app.onUnmount?.(stop)
  },
}
