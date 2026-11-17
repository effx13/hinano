import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function SourcesTab() {
  return <div class="placeholder">Sources</div>
}

export function sourcesPlugin(): NoahPlugin {
  return definePlugin({
    id: 'sources',
    name: 'Sources',
    render(container, context) {
      const removeStyle = injectStyle(context.root, css)
      const dispose = render(() => <SourcesTab />, container)
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}
