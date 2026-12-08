import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import type { OwnActivity } from './collector'
import { createCollector } from './collector'
import { PerformancePanel } from './panel'
import css from './styles.css?inline'

export function mount(container: HTMLElement, context: PluginContext, own: OwnActivity): Cleanup {
  const collector = createCollector(own)
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(
    () => <PerformancePanel context={context} collector={collector} />,
    container,
  )
  return () => {
    dispose()
    removeStyle()
    collector.dispose()
  }
}
