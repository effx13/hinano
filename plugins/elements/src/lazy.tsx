import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import type { DomModel } from './model'
import { ElementsPanel } from './panel'
import css from './styles.css?inline'

export { createDomModel } from './model'
export { searchNodes } from './page/search'

export function mount(container: HTMLElement, context: PluginContext, model: DomModel): Cleanup {
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  model.setActive(context.ui.isActive())
  const dispose = render(() => <ElementsPanel context={context} model={model} />, container)
  return () => {
    dispose()
    removeStyle()
  }
}
