import type { HookDefinition, HookHandle } from './types'

const KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'
const MAX_RENDERERS = 16

/** The part of a React fiber root the hook looks at. */
export interface ReactFiberRoot {
  current: { memoizedState?: { element?: unknown } | null }
}

/** Hook methods React calls on every commit. */
export interface ReactHookTarget {
  onCommitFiberRoot(id: number, root: ReactFiberRoot, priority?: unknown, didError?: boolean): void
  onCommitFiberUnmount(id: number, fiber: unknown): void
  onPostCommitFiberRoot(id: number, root: ReactFiberRoot): void
  setStrictMode?(id: number, on: boolean): void
}

/**
 * noah's stand-in for `__REACT_DEVTOOLS_GLOBAL_HOOK__`. It records renderers and mounted
 * roots until the React plugin installs the real DevTools hook, then forwards every call to
 * `target`, translating renderer ids through `ids`.
 */
export interface ReactStubHook extends ReactHookTarget {
  readonly supportsFiber: true
  readonly supportsFlight: true
  readonly renderers: Map<number, unknown>
  readonly roots: Map<number, Set<ReactFiberRoot>>
  readonly ids: Map<number, number>
  target: ReactHookTarget | null
  inject(renderer: unknown): number
  getFiberRoots(id: number): Set<ReactFiberRoot>
  checkDCE(fn: unknown): void
  setStrictMode(id: number, on: boolean): void
}

export interface ReactHookHandle extends HookHandle {
  /** The stub, or `undefined` when the page already had a hook, such as the browser extension's. */
  readonly stub: ReactStubHook | undefined
}

/** Creates the stub hook without installing it. */
export function createReactStub(): ReactStubHook {
  const renderers = new Map<number, unknown>()
  const roots = new Map<number, Set<ReactFiberRoot>>()
  const ids = new Map<number, number>()
  let next = 0

  const getFiberRoots = (id: number) => {
    let set = roots.get(id)
    if (!set) roots.set(id, (set = new Set()))
    return set
  }

  const stub: ReactStubHook = {
    supportsFiber: true,
    supportsFlight: true,
    renderers,
    roots,
    ids,
    target: null,
    inject(renderer) {
      const id = ++next
      if (renderers.size < MAX_RENDERERS) renderers.set(id, renderer)
      return id
    },
    getFiberRoots,
    checkDCE() {},
    onCommitFiberRoot(id, root, priority, didError) {
      if (renderers.has(id)) {
        const state = root.current.memoizedState
        if (state == null || state.element == null) getFiberRoots(id).delete(root)
        else getFiberRoots(id).add(root)
      }
      const real = ids.get(id)
      if (stub.target && real !== undefined)
        stub.target.onCommitFiberRoot(real, root, priority, didError)
    },
    onCommitFiberUnmount(id, fiber) {
      const real = ids.get(id)
      if (stub.target && real !== undefined) stub.target.onCommitFiberUnmount(real, fiber)
    },
    onPostCommitFiberRoot(id, root) {
      const real = ids.get(id)
      if (stub.target && real !== undefined) stub.target.onPostCommitFiberRoot(real, root)
    },
    setStrictMode(id, on) {
      const real = ids.get(id)
      if (stub.target && real !== undefined) stub.target.setStrictMode?.(real, on)
    },
  }

  return stub
}

export const reactHook: HookDefinition<ReactHookHandle> = {
  id: 'react',
  install(target) {
    const host = target as unknown as Record<
      string,
      { renderers?: Map<number, unknown> } | undefined
    >

    if (Object.prototype.hasOwnProperty.call(host, KEY)) {
      return { stub: undefined, detected: () => (host[KEY]?.renderers?.size ?? 0) > 0 }
    }

    const stub = createReactStub()
    // Configurable, so the React plugin can swap in the real hook later.
    Object.defineProperty(host, KEY, { configurable: true, writable: true, value: stub })

    return { stub, detected: () => stub.renderers.size > 0 }
  },
}
