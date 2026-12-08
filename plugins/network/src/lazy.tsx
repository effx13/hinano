import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { NetworkPanel } from './panel'
import type { NetworkStore } from './store'
import css from './styles.css?inline'

export function mount(
  container: HTMLElement,
  context: PluginContext,
  store: NetworkStore,
): Cleanup {
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(() => <NetworkPanel store={store} />, container)
  return () => {
    dispose()
    removeStyle()
  }
}
