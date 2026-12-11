import { definePlugin, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import type { RemoteObjectId, Session } from '@hinano/protocol'
import { elementsDomain } from './agent'
import { loadPanel } from './load'
import type { DomModel } from './model'

declare module '@hinano/plugin-kit' {
  interface HinanoCommands {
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
 * Creates the Elements panel: a live DOM tree with search and editing, matched styles that can be
 * edited, computed styles, the box model, and an on-page element picker with highlight overlay.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * Besides the tab, the plugin installs {@link elementsDomain} in the page agent and registers
 * the `elements.revealObject` command. The DOM tree is loaded the first time the tab is shown or
 * the command runs, and follows page mutations after that.
 *
 * @remarks
 * hinano's own UI (`<hinano-devtools>` and the highlight overlay) is hidden from the tree. Matched
 * rules from cross-origin stylesheets without CORS headers cannot be read, so they are missing
 * from the Styles view; computed styles are always complete. Rules
 * are edited through the CSSOM, which keeps no source text: edits last until the page reloads, and
 * after a shorthand that uses `var()` its longhands are listed without values.
 *
 * @returns A new plugin instance with id `elements`. Create one per hinano instance.
 *
 * @example
 * import { init, elementsPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [elementsPlugin()] })
 */
export function elementsPlugin(): HinanoPlugin {
  let model: DomModel | undefined

  const ensureModel = async (session: Session) => {
    const { createDomModel } = await loadPanel()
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
        const current = await ensureModel(context.session)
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

    render: (container, context) =>
      mountLazy(
        container,
        () => Promise.all([loadPanel(), ensureModel(context.session)]),
        ([panel, current]) => panel.mount(container, context, current),
      ),
  })
}

export { elementsDomain }

export default elementsPlugin
