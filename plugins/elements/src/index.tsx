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
    /**
     * Opens the Elements panel, expands the tree down to the DOM node behind a remote object,
     * and selects it. The Console uses it to make logged nodes clickable.
     *
     * Provided by {@link elementsPlugin}. Works before the Elements tab has ever been opened;
     * the DOM tree is loaded on demand.
     *
     * @param objectId - Id of a remote object, such as `RemoteObject.objectId` from a console
     * message or `Runtime.evaluate` result.
     * @throws When the object has been released or is not a DOM node.
     *
     * @example
     * const { result } = await context.session.send('Runtime.evaluate', {
     *   expression: 'document.querySelector("main")',
     * })
     * if (result.objectId) await context.commands.execute('elements.revealObject', result.objectId)
     */
    'elements.revealObject': (objectId: RemoteObjectId) => Promise<void>
  }
}

/**
 * Creates the Elements panel: a live DOM tree with search and editing, computed and matched
 * styles, the box model, and an on-page element picker with highlight overlay.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing noah with `createNoah`.
 *
 * Besides the tab, the plugin installs {@link elementsDomain} in the page agent and registers
 * the `elements.revealObject` command. The DOM tree is loaded the first time the tab is shown or
 * the command runs, and follows page mutations after that.
 *
 * @remarks
 * noah's own UI (`<noah-devtools>` and the highlight overlay) is hidden from the tree. Matched
 * rules from cross-origin stylesheets without CORS headers cannot be read, so they are missing
 * from the Styles view; computed styles are always complete.
 *
 * @returns A new plugin instance with id `elements`. Create one per noah instance.
 *
 * @example
 * import { init, elementsPlugin } from '@noah/devtools'
 *
 * init({ defaults: false, plugins: [elementsPlugin()] })
 */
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
