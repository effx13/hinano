import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'

const GROUP = 'hinano-css-overview'
const REVEAL = 'elements.revealObject'

/** Shows page elements through the Elements panel. */
export interface ElementLinks {
  /** Highlights an element on the page, or removes the highlight. */
  highlight(element: Element | undefined): Promise<void>
  /**
   * Opens the Elements panel at an element.
   *
   * @returns Why it could not, or `undefined` when it did.
   */
  reveal(element: Element): Promise<string | undefined>
  dispose(): void
}

/**
 * Creates the links from this panel to the Elements panel.
 */
export function createElementLinks(context: PluginContext, objects: ObjectAccess): ElementLinks {
  const { session } = context
  let token = 0
  let overlay: Promise<unknown> | undefined

  const hide = () =>
    session.send('Overlay.hideHighlight', {}).then(
      () => undefined,
      () => undefined,
    )

  const nodeIdOf = async (element: Element) => {
    const objectId = objects.register(element, GROUP)
    if (!objectId) throw new Error()
    try {
      return (await session.send('DOM.requestNode', { objectId })).nodeId
    } finally {
      objects.release(objectId)
    }
  }

  return {
    async highlight(element) {
      const mine = ++token
      if (!element?.isConnected) return hide()
      try {
        await (overlay ??= Promise.all([
          session.send('DOM.enable', {}),
          session.send('Overlay.enable', {}),
        ]))
        const nodeId = await nodeIdOf(element)
        if (mine === token) await session.send('Overlay.highlightNode', { nodeId })
      } catch {
        overlay = undefined
        await hide()
      }
    },
    async reveal(element) {
      // The command is declared by the Elements plugin, which this package does not depend on.
      const registry = context.commands as unknown as {
        has(id: string): boolean
        execute(id: string, objectId: string): Promise<void>
      }
      if (!element.isConnected) return 'The element is no longer in the page'
      if (!registry.has(REVEAL)) return 'The Elements panel is not loaded'
      const objectId = objects.register(element, GROUP)
      if (!objectId) return 'Could not reveal the element'
      try {
        await registry.execute(REVEAL, objectId)
        return undefined
      } catch (reason) {
        return (reason as Error).message || 'Could not reveal the element'
      } finally {
        objects.release(objectId)
      }
    },
    dispose() {
      token++
      void hide()
      objects.releaseGroup(GROUP)
    },
  }
}

/**
 * Scrolls an element to where it can be seen, unless it is already on screen.
 *
 * @param bottom - Top edge of the devtools panel, which hides what is below it.
 */
export function bringIntoView(element: Element, bottom: number) {
  const { top, bottom: end } = element.getBoundingClientRect()
  const limit = bottom > 120 ? Math.min(bottom, innerHeight) : innerHeight
  if (top < 0 || Math.min(end, top + 60) > limit) element.scrollIntoView({ block: 'start' })
}

/** A short label for an element: its tag with its id or up to two classes. */
export function labelOf(element: Element): string {
  const name = element.localName
  if (element.id) return `${name}#${element.id}`
  return [name, ...Array.from(element.classList).slice(0, 2)].join('.')
}
