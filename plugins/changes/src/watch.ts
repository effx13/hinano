import type { PluginContext } from '@hinano/plugin-kit'
import type { Journal } from './journal'

type Params = Record<string, unknown>
type Send = (method: string, params: Params) => Promise<unknown>

/** Page-side access to the protocol: runs a command and looks up remote objects. */
export interface AgentAccess {
  call: Send
  getObject(id: string): unknown
  /** Gives a page value an object id, until {@link AgentAccess.release}. */
  register(value: unknown): string
  release(): void
  target: typeof globalThis
}

const NODE_EDITS = new Set([
  'CSS.setInlineStyle',
  'DOM.removeAttribute',
  'DOM.removeNode',
  'DOM.setAttributesAsText',
  'DOM.setAttributeValue',
  'DOM.setNodeValue',
  'DOM.setOuterHTML',
])

const STORAGE_EDITS = new Set([
  'DOMStorage.clear',
  'DOMStorage.removeDOMStorageItem',
  'DOMStorage.setDOMStorageItem',
])

// Other commands of the CSS domain that edit styles, whatever they are called.
const STYLE_EDIT = /^CSS\.(set|add|create|delete|edit|remove)/

/**
 * Records the edit commands hinano's panels send. Each one runs synchronously between two
 * snapshots of its target, so changes the page makes are never mistaken for the user's.
 */
export function watchEdits(
  session: PluginContext['session'],
  agent: AgentAccess,
  journal: Journal,
): () => void {
  const host = session as unknown as { send: Send }
  const original = host.send
  let active = true

  const resolve = async (nodeId: unknown): Promise<Node | undefined> => {
    try {
      const { object } = (await agent.call('DOM.resolveNode', {
        nodeId,
        objectGroup: 'changes',
      })) as { object: { objectId?: string } }
      return agent.getObject(object.objectId ?? '') as Node | undefined
    } catch {
      return undefined
    } finally {
      agent.release()
    }
  }

  const areaOf = (params: Params) => {
    const local = (params.storageId as { isLocalStorage?: boolean } | undefined)?.isLocalStorage
    try {
      return local
        ? { name: 'Local storage', storage: agent.target.localStorage }
        : { name: 'Session storage', storage: agent.target.sessionStorage }
    } catch {
      return undefined
    }
  }

  const send: Send = async (method, params) => {
    if (active && NODE_EDITS.has(method)) {
      const node = await resolve(params.nodeId)
      if (node) return journal.editNode(node, () => agent.call(method, params))
    } else if (active && STYLE_EDIT.test(method)) {
      const { document } = agent.target
      if (document) return journal.editStyles(document, () => agent.call(method, params))
    } else if (active && STORAGE_EDITS.has(method)) {
      const area = areaOf(params)
      if (area) {
        return journal.editStorage(area.name, area.storage, () => agent.call(method, params))
      }
    }
    return original(method, params)
  }

  host.send = send
  return () => {
    active = false
    if (host.send === send) host.send = original
  }
}
