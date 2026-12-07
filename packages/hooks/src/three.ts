import type { HookDefinition, HookHandle } from './types'

const KEY = '__THREE_DEVTOOLS__'
const MAX = 32

/** Handle of the `three` early hook, from `context.hook('three')`. */
export interface ThreeHookHandle extends HookHandle {
  /** three.js `REVISION` of the copy that registered, such as `'186'`. */
  readonly revision: string | undefined
  /** Every `Scene` created so far, oldest first, up to 32. */
  readonly scenes: readonly object[]
  /** Every renderer created so far (`WebGLRenderer`, `WebGPURenderer`), oldest first, up to 32. */
  readonly renderers: readonly object[]
  /**
   * Calls `listener` whenever three.js registers or a scene or renderer is created.
   *
   * @returns A function that removes the listener.
   */
  subscribe(listener: () => void): () => void
}

export const threeHook: HookDefinition<ThreeHookHandle> = {
  id: 'three',
  install(target) {
    const host = target as unknown as Record<string, unknown>
    if (host[KEY] || typeof target.EventTarget !== 'function') return undefined

    const devtools = new target.EventTarget()
    const scenes: object[] = []
    const renderers: object[] = []
    const listeners = new Set<() => void>()
    let revision: string | undefined

    const notify = () =>
      listeners.forEach((listener) => {
        try {
          listener()
        } catch {}
      })

    devtools.addEventListener('register', (event) => {
      revision = String((event as CustomEvent<{ revision?: unknown }>).detail?.revision ?? '')
      notify()
    })
    devtools.addEventListener('observe', (event) => {
      const object = (event as CustomEvent<Record<string, unknown> | null>).detail
      if (!object) return
      const list = object.isScene ? scenes : 'render' in object ? renderers : undefined
      if (!list || list.includes(object)) return
      list.push(object)
      if (list.length > MAX) list.shift()
      notify()
    })
    host[KEY] = devtools

    return {
      get revision() {
        return revision
      },
      scenes,
      renderers,
      detected: () => revision !== undefined || scenes.length > 0,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  },
}
