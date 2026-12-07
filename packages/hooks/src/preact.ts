import type { HookDefinition, HookHandle } from './types'

const KEY = '__PREACT_DEVTOOLS__'

type Options = Record<string, ((...args: unknown[]) => unknown) | undefined>

/** A copy of Preact that attached through `preact/devtools` (imported by `preact/debug`). */
export interface PreactRenderer {
  /** Preact version, such as `'10.27.2'`. */
  readonly version: string
  /** Preact's `Fragment`, to tell fragments apart from components. */
  readonly Fragment: unknown
}

/** Handle of the `preact` early hook, from `context.hook('preact')`. */
export interface PreactHookHandle extends HookHandle {
  /** Copies of Preact that attached, usually one. */
  readonly renderers: readonly PreactRenderer[]
  /** Elements passed to `render()` or `hydrate()` since Preact attached. */
  readonly containers: readonly Element[]
  /**
   * Calls `listener` (at most every 100 ms) after Preact commits a render.
   *
   * @returns A function that removes the listener.
   */
  subscribe(listener: () => void): () => void
}

export const preactHook: HookDefinition<PreactHookHandle> = {
  id: 'preact',
  install(target) {
    const host = target as unknown as Record<string, unknown>
    if (host[KEY]) return undefined

    const renderers: PreactRenderer[] = []
    const containers: Element[] = []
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

    // Preact's mangled option names: `__` runs on render(), `__c` after each commit.
    const wrap = (options: Options, name: string, after: (...args: unknown[]) => void) => {
      const previous = options[name]
      options[name] = (...args: unknown[]) => {
        after(...args)
        return previous?.(...args)
      }
    }

    host[KEY] = {
      attachPreact(version: string, options: Options, config: { Fragment?: unknown }) {
        renderers.push({ version, Fragment: config?.Fragment })
        wrap(options, '__', (_vnode, parent) => {
          const node = parent as (Element & { documentElement?: Element }) | undefined
          const container = node?.nodeType === 9 ? node.documentElement : node
          if (container && !containers.includes(container)) containers.push(container)
        })
        wrap(options, '__c', notify)
        notify()
      },
    }

    return {
      renderers,
      containers,
      detected: () => renderers.length > 0,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  },
}
