import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { sourcesDomain } from './agent'
import css from './styles.css?inline'

function SourcesPanel() {
  return <div class="placeholder">Sources</div>
}

/** Scripts, stylesheets and other resources loaded by the page. */
export function sourcesPlugin(): NoahPlugin {
  return definePlugin({
    id: 'sources',
    name: 'Sources',
    order: 50,
    agent: sourcesDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <SourcesPanel />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default sourcesPlugin
