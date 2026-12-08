import type { RemoteObjectId } from '@hinano/protocol'
import { defineDomain } from './domain'
import type { DomainFactory } from './domain'
import type { ObjectStore } from './object-store'

/**
 * Direct access to the agent's object store for code that runs in the page next to the agent,
 * such as a panel that holds a DOM node and needs an `objectId` for it. Made by
 * {@link createObjectAccess}.
 */
export interface ObjectAccess {
  /**
   * Connects the access to an agent. Install it with a plugin's `agent` field,
   * `createAgent({ domains })` or `agent.use()`. It handles no methods and emits no events.
   */
  readonly domain: DomainFactory
  /**
   * Stores a value in the agent's object store, like a `Runtime.evaluate` result.
   *
   * @param value - Any page value, such as an element.
   * @param group - Object group to file it under.
   * @returns The new object id, or `undefined` while the domain is not installed. The store
   * keeps the value alive until the id or its group is released.
   */
  register(value: unknown, group: string): RemoteObjectId | undefined
  /**
   * Returns the page value behind an object id.
   *
   * @param objectId - An id from any domain of the same agent, such as `DOM.resolveNode`.
   * @returns The value, or `undefined` when the id is unknown, released, or the domain is not
   * installed.
   */
  resolve(objectId: RemoteObjectId): unknown
  /**
   * Releases one object, once the id has served its purpose. Unknown ids are ignored.
   *
   * @param objectId - An id from {@link ObjectAccess.register}.
   */
  release(objectId: RemoteObjectId): void
  /**
   * Releases every object in a group.
   *
   * @param group - Object group name.
   */
  releaseGroup(group: string): void
}

/**
 * Creates a handle on the object store of the agent its `domain` is installed into, so
 * in-page code can turn a value into an `objectId` and back without evaluating code or
 * parking the value on a page global.
 *
 * @returns The access. Its methods do nothing until `domain` is installed, and again after
 * the domain is released.
 *
 * @remarks
 * It only works in the realm the agent runs in. Each access belongs to one agent: installing
 * its domain into a second agent moves it there.
 *
 * @example
 * ```ts
 * const objects = createObjectAccess()
 *
 * export const myPlugin = definePlugin({
 *   id: 'mine',
 *   name: 'Mine',
 *   agent: objects.domain,
 *   render(container, { session }) {
 *     const nodeIdOf = async (element: Element) => {
 *       const objectId = objects.register(element, 'mine')
 *       if (!objectId) return undefined
 *       try {
 *         return (await session.send('DOM.requestNode', { objectId })).nodeId
 *       } finally {
 *         objects.release(objectId)
 *       }
 *     }
 *     return () => objects.releaseGroup('mine')
 *   },
 * })
 * ```
 */
export function createObjectAccess(): ObjectAccess {
  let store: ObjectStore | undefined
  return {
    domain: defineDomain((context) => {
      const own = context.store
      store = own
      return {
        names: [],
        handlers: {},
        dispose() {
          if (store === own) store = undefined
        },
      }
    }),
    register: (value, group) => store?.register(value, group),
    resolve: (objectId) => store?.get(objectId),
    release: (objectId) => store?.release(objectId),
    releaseGroup: (group) => store?.releaseGroup(group),
  }
}
