import type { HinanoPlugin, PluginContext } from '@hinano/plugin-kit'

type AgentDomain = Extract<NonNullable<HinanoPlugin['agent']>, (...args: never[]) => unknown>
type Store = Parameters<AgentDomain>[0]['store']

const GROUP = 'hinano-accessibility'
const REVEAL = 'elements.revealObject'

let store: Store | undefined

/** Connects the panel to the agent's object store, to hand elements to the Elements panel. */
export const objects: AgentDomain = (context) => {
  const own = context.store
  store = own
  return {
    names: [],
    handlers: {},
    dispose() {
      if (store === own) store = undefined
    },
  }
}

async function withObject<T>(element: Element, use: (objectId: string) => Promise<T>) {
  const current = store
  if (!current) throw new Error('The page agent is not available')
  const objectId = current.register(element, GROUP)
  try {
    return await use(objectId)
  } finally {
    current.release(objectId)
  }
}

/** Highlights page elements and reveals them in the Elements panel. */
export interface PageElements {
  /** Highlights an element on the page, or clears the highlight. */
  highlight(element: Element | undefined): Promise<void>
  /** Opens the Elements panel at an element. Rejects when that is not possible. */
  reveal(element: Element): Promise<void>
}

export function createPageElements(context: PluginContext): PageElements {
  const { session } = context
  let enabled: Promise<unknown> | undefined
  let token = 0

  const enable = () =>
    (enabled ??= Promise.all([session.send('DOM.enable', {}), session.send('Overlay.enable', {})]))

  return {
    async highlight(element) {
      const own = ++token
      try {
        if (!element) {
          if (enabled) await session.send('Overlay.hideHighlight', {})
          return
        }
        await enable()
        const { nodeId } = await withObject(element, (objectId) =>
          session.send('DOM.requestNode', { objectId }),
        )
        if (own === token) await session.send('Overlay.highlightNode', { nodeId })
      } catch {
        enabled = undefined
      }
    },
    async reveal(element) {
      // The command is declared by the Elements plugin, which this package does not depend on.
      const commands = context.commands as unknown as {
        has(id: string): boolean
        execute(id: string, objectId: string): Promise<void>
      }
      if (!commands.has(REVEAL)) throw new Error('The Elements panel is not loaded')
      await withObject(element, (objectId) => commands.execute(REVEAL, objectId))
    },
  }
}

/** Scrolls an element into the part of the window above `bottom`, unless it is there already. */
export function bringIntoView(element: Element, bottom: number): void {
  const rect = element.getBoundingClientRect()
  const limit = bottom > 120 ? Math.min(bottom, innerHeight) : innerHeight
  if (rect.top < 0 || Math.min(rect.bottom, rect.top + 60) > limit) {
    element.scrollIntoView({ block: 'start' })
  }
}
