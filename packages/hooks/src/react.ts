import type { HookDefinition, HookHandle } from './types'

const KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'
const MAX_RENDERERS = 16

/**
 * The part of a React fiber root the hook looks at. A root whose current element is empty
 * has been unmounted.
 */
export interface ReactFiberRoot {
  /** The committed fiber tree of the root. */
  current: { memoizedState?: { element?: unknown } | null }
}

/**
 * Hook methods React calls on every commit. The real React DevTools backend implements them;
 * the stub forwards to it once {@link ReactStubHook.target} is set.
 */
export interface ReactHookTarget {
  /** Called after React commits a root, with the renderer id it got from `inject`. */
  onCommitFiberRoot(id: number, root: ReactFiberRoot, priority?: unknown, didError?: boolean): void
  /** Called for each fiber removed during a commit. */
  onCommitFiberUnmount(id: number, fiber: unknown): void
  /** Called after passive effects of a commit have run. */
  onPostCommitFiberRoot(id: number, root: ReactFiberRoot): void
  /** Called when React enters or leaves Strict Mode double rendering. */
  setStrictMode?(id: number, on: boolean): void
}

/**
 * hinano's stand-in for `__REACT_DEVTOOLS_GLOBAL_HOOK__`. It records renderers and mounted
 * roots until the React plugin installs the real DevTools hook, then forwards every call to
 * `target`, translating renderer ids through `ids`.
 */
export interface ReactStubHook extends ReactHookTarget {
  /** Tells React that fiber-based devtools are supported, so it registers its renderer. */
  readonly supportsFiber: true
  /** Tells React Server Components that a devtools hook is listening. */
  readonly supportsFlight: true
  /** Renderers registered through `inject`, keyed by stub id. At most 16 are kept. */
  readonly renderers: Map<number, unknown>
  /** Currently mounted roots per stub renderer id, kept up to date on every commit. */
  readonly roots: Map<number, Set<ReactFiberRoot>>
  /**
   * Maps stub renderer ids to the ids the real DevTools hook assigned when the React plugin
   * re-injected the renderers. Calls for unmapped ids are not forwarded.
   */
  readonly ids: Map<number, number>
  /** The real DevTools hook to forward commits to, or `null` until the React plugin sets it. */
  target: ReactHookTarget | null
  /**
   * Called by React when a renderer such as `react-dom` initializes.
   *
   * @returns The id React passes to every later call.
   */
  inject(renderer: unknown): number
  /** Returns the live set of mounted roots for a renderer, creating it if needed. */
  getFiberRoots(id: number): Set<ReactFiberRoot>
  /** Called by React to check for dead-code elimination in production builds. Does nothing. */
  checkDCE(fn: unknown): void
  /** Forwards Strict Mode changes to the real hook. */
  setStrictMode(id: number, on: boolean): void
}

/** Registry entry of the `react` early hook, read with `getHook<ReactHookHandle>('react')`. */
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
