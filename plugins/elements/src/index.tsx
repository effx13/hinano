import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import type { RemoteObjectId, Session } from '@noah/protocol'
import { render } from 'solid-js/web'
import { elementsDomain } from './agent'
import { createDomModel } from './model'
import type { DomModel } from './model'
import { ElementsPanel } from './panel'
import css from './styles.css?inline'

declare module '@noah/plugin-kit' {
  interface NoahCommands {
    /** Opens the Elements panel and selects the DOM node behind a remote object. */
    'elements.revealObject': (objectId: RemoteObjectId) => Promise<void>
  }
}

/** DOM tree inspector with styles, box model and element picking. */
export function elementsPlugin(): NoahPlugin {
  let model: DomModel | undefined

  const ensureModel = (session: Session) => {
    if (!model) {
      model = createDomModel(session)
      void model.load()
    }
    return model
  }

  return definePlugin({
    id: 'elements',
    name: 'Elements',
    order: 20,
    agent: elementsDomain,

    setup(context) {
      const off = context.commands.register('elements.revealObject', async (objectId) => {
        const current = ensureModel(context.session)
        await current.ready()
        const { nodeId } = await context.session.send('DOM.requestNode', { objectId })
        context.ui.show('elements')
        current.reveal(nodeId)
      })

      return () => {
        off()
        model?.dispose()
        model = undefined
      }
    },

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const current = ensureModel(context.session)
      current.setActive(context.ui.isActive())
      const dispose = render(() => <ElementsPanel context={context} model={current} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export { elementsDomain }

export default elementsPlugin
