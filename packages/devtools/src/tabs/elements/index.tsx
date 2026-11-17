import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import css from './styles.css?inline'

function ElementsTab() {
  return <div class="placeholder">Elements</div>
}

export function elementsPlugin(): NoahPlugin {
  return definePlugin({
    id: 'elements',
    name: 'Elements',
    render(container, context) {
      const removeStyle = injectStyle(context.root, css)
      const dispose = render(() => <ElementsTab />, container)
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}
