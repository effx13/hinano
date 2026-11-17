import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function InfoTab() {
  return <div class="placeholder">Info</div>
}

export function infoPlugin(): NoahPlugin {
  return definePlugin({
    id: 'info',
    name: 'Info',
    render(container, context) {
      const removeStyle = injectStyle(context.root, css)
      const dispose = render(() => <InfoTab />, container)
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}
