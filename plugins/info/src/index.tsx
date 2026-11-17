import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function InfoPanel() {
  return <div class="placeholder">Info</div>
}

/** Device, browser and page information. */
export function infoPlugin(): NoahPlugin {
  return definePlugin({
    id: 'info',
    name: 'Info',
    order: 60,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <InfoPanel />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default infoPlugin
