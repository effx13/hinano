import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { resourcesDomain } from './agent'
import css from './styles.css?inline'

function ResourcesPanel() {
  return <div class="placeholder">Resources</div>
}

/** Storage, cookies, IndexedDB and caches of the page. */
export function resourcesPlugin(): NoahPlugin {
  return definePlugin({
    id: 'resources',
    name: 'Resources',
    order: 40,
    agent: resourcesDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <ResourcesPanel />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default resourcesPlugin
