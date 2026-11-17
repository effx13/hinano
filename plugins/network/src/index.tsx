import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { networkDomain } from './agent'
import css from './styles.css?inline'

function NetworkPanel() {
  return <div class="placeholder">Network</div>
}

/** Requests made by the page with headers, timing and bodies. */
export function networkPlugin(): NoahPlugin {
  return definePlugin({
    id: 'network',
    name: 'Network',
    order: 30,
    agent: networkDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <NetworkPanel />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default networkPlugin
