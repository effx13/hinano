import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function ApplicationTab() {
  return <div class="placeholder">Application</div>
}

export function applicationPlugin(): NoahPlugin {
  return definePlugin({
    id: 'application',
    name: 'Application',
    render(container, context) {
      const removeStyle = injectStyle(context.root, css)
      const dispose = render(() => <ApplicationTab />, container)
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}
