import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { elementsDomain } from './agent'
import css from './styles.css?inline'

function ElementsPanel() {
  return <div class="placeholder">Elements</div>
}

/** DOM tree inspector with styles, box model and element picking. */
export function elementsPlugin(): NoahPlugin {
  return definePlugin({
    id: 'elements',
    name: 'Elements',
    order: 20,
    agent: elementsDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <ElementsPanel />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default elementsPlugin
