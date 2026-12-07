import type { HookDefinition, HookHandle } from './types'

const KEY = '__VUE_DEVTOOLS_GLOBAL_HOOK__'
const REPLAY = '__VUE_DEVTOOLS_HOOK_REPLAY__'

type Listener = (...args: unknown[]) => void

/** Handle of the `vue` early hook, from `context.hook('vue')`. */
export interface VueHookHandle extends HookHandle {
  /** Vue 3 apps that are mounted, oldest first. Each is the object `createApp` returned. */
  readonly apps: readonly object[]
  /**
   * Calls `listener` (at most every 100 ms) when an app mounts or unmounts, or, in
   * development builds, when a component is added, updated or removed.
   *
   * @returns A function that removes the listener.
   */
  subscribe(listener: () => void): () => void
}

export const vueHook: HookDefinition<VueHookHandle> = {
  id: 'vue',
  install(target) {
    const host = target as unknown as Record<string, unknown>
    if (host[KEY]) return undefined

    const apps: object[] = []
    const events = new Map<string, Set<Listener>>()
    const listeners = new Set<() => void>()
    let pending: ReturnType<typeof setTimeout> | undefined

    const notify = () => {
      pending ??= setTimeout(() => {
        pending = undefined
        listeners.forEach((listener) => {
          try {
            listener()
          } catch {}
        })
      }, 100)
    }

    const on = (event: string, listener: Listener) => {
      let set = events.get(event)
      if (!set) events.set(event, (set = new Set()))
      set.add(listener)
    }
    const off = (event: string, listener: Listener) => events.get(event)?.delete(listener)

    const hook = {
      enabled: true,
      apps,
      on,
      off,
      once(event: string, listener: Listener) {
        const once: Listener = (...args) => {
          off(event, once)
          listener(...args)
        }
        on(event, once)
      },
      emit(event: string, ...args: unknown[]) {
        const app = args[0] as object
        if (event === 'app:init' && app && !apps.includes(app)) apps.push(app)
        if (event === 'app:unmount') apps.splice(apps.indexOf(app) >>> 0, 1)
        if (event.startsWith('app:') || event.startsWith('component:')) notify()
        events.get(event)?.forEach((listener) => listener(...args))
      },
    }
    host[KEY] = hook

    // Vue loaded before the hook waits up to 3 seconds for a late one.
    const replay = host[REPLAY]
    if (Array.isArray(replay)) {
      host[REPLAY] = null
      replay.forEach((connect: (hook: unknown) => void) => connect(hook))
    }

    return {
      apps,
      detected: () => apps.length > 0,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  },
}
