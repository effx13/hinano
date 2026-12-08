import type { HookDefinition, HookHandle } from './types'

/** An owner from Solid's development build: a root, a component or a computation. */
export interface SolidOwner {
  owner: SolidOwner | null
  owned: SolidOwner[] | null
  sourceMap?: Array<{ value: unknown; name?: string; observers?: unknown }>
  component?: (props: unknown) => unknown
  props?: Record<string, unknown>
  name?: string
  value?: unknown
  pure?: boolean
  observers?: unknown
}

/** The `DEV` export of `solid-js` in development builds. */
export interface SolidDev {
  hooks: {
    afterCreateOwner?: ((owner: SolidOwner) => void) | null
    afterUpdate?: (() => void) | null
  }
  writeSignal(signal: unknown, value: unknown): unknown
}

/** Handle of the `solid` early hook, from `context.hook('solid')`. */
export interface SolidHookHandle extends HookHandle {
  /** Root owners seen so far. Disposed roots are dropped as they are found. */
  readonly roots: ReadonlySet<SolidOwner>
  /**
   * Roots created under `owner`, such as the one per item of `<For>`. Solid does not list
   * them in `owner.owned`. Disposed ones are dropped as they are found.
   */
  detached(owner: SolidOwner): SolidOwner[]
  /** The attached `DEV` object, for writing signals. */
  readonly dev: SolidDev | undefined
  /**
   * Connects a development build of Solid. `@hinano/solid` calls this for you, from
   * `<HinanoDevtools />` or `attachSolid()`.
   *
   * @param dev - `DEV` from `solid-js`. Production builds have none, and nothing happens.
   * @param owner - Any owner in the app, such as `getOwner()` in a component, so roots
   * created before attaching are found too.
   */
  attach(dev: SolidDev | undefined, owner?: SolidOwner | null): void
}

export const solidHook: HookDefinition<SolidHookHandle> = {
  id: 'solid',
  install() {
    const roots = new Set<SolidOwner>()
    const children = new WeakMap<SolidOwner, Set<SolidOwner>>()
    let dev: SolidDev | undefined

    const addRoot = (owner: SolidOwner | null | undefined) => {
      let root = owner
      while (root?.owner) root = root.owner
      if (root) roots.add(root)
    }

    return {
      roots,
      get dev() {
        return dev
      },
      detected: () => !!dev,
      detached(owner) {
        const set = children.get(owner)
        if (!set) return []
        for (const child of set) if (!child.owned && !child.sourceMap) set.delete(child)
        return [...set]
      },
      attach(next, owner) {
        if (!next) return
        if (next !== dev) {
          dev = next
          const previous = next.hooks.afterCreateOwner
          next.hooks.afterCreateOwner = (created) => {
            previous?.(created)
            const parent = created.owner
            if (!parent) roots.add(created)
            else if (!('fn' in created)) {
              let set = children.get(parent)
              if (!set) children.set(parent, (set = new Set()))
              set.add(created)
            }
          }
        }
        addRoot(owner)
      },
    }
  },
}
