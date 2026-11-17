import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function NetworkTab() {
  return <div class="placeholder">Network</div>
}

export function networkPlugin(): NoahPlugin {
  return definePlugin({
    id: 'network',
    name: 'Network',
    render(container, context) {
      const removeStyle = injectStyle(context.root, css)
      const dispose = render(() => <NetworkTab />, container)
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}
