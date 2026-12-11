import type { ReactHookHandle } from '@hinano/hooks'

const HOOK = '__REACT_DEVTOOLS_GLOBAL_HOOK__'
const CONTAINER = '__reactContainer$'
const MAX_FIBERS = 50_000
const MAX_HOOKS = 200
const HOST = 5
// Function components, forwardRef and memo: the fibers that can own hooks.
const WITH_HOOKS = new Set([0, 2, 11, 14, 15])

/** The parts of a React fiber the plugin reads. */
export interface Fiber {
  tag: number
  type?: unknown
  stateNode?: unknown
  memoizedState?: unknown
  memoizedProps?: unknown
  child?: Fiber | null
  sibling?: Fiber | null
}

interface Root {
  current?: unknown
}

/** The devtools hook object React calls on every commit, hinano's stub or a real one. */
export interface CommitHook {
  onCommitFiberRoot(...args: unknown[]): unknown
  renderers?: Map<number, unknown>
  getFiberRoots?(id: number): Set<Root>
}

/** Returns every devtools hook React may be talking to on this page. */
export function commitHooks(handle: ReactHookHandle | undefined, win: Window): CommitHook[] {
  const own = handle?.stub as unknown as CommitHook | undefined
  const current = (win as unknown as Record<string, CommitHook | undefined>)[HOOK]
  return [...new Set([own, current])].filter(
    (hook): hook is CommitHook => typeof hook?.onCommitFiberRoot === 'function',
  )
}

function rootsOf(hook: CommitHook): Root[] {
  try {
    const ids = [...(hook.renderers?.keys() ?? [])]
    return ids.flatMap((id) => Array.from(hook.getFiberRoots?.(id) ?? []))
  } catch {
    return []
  }
}

// React keeps the root fiber on the container it renders into, which still finds the root
// when hinano loaded after React.
function rootsInPage(doc: Document): Root[] {
  const roots = new Set<Root>()
  for (const node of [doc, ...doc.querySelectorAll('*')]) {
    for (const key of Object.keys(node)) {
      if (!key.startsWith(CONTAINER)) continue
      const root = (node as unknown as Record<string, Fiber | null>)[key]?.stateNode
      if (root) roots.add(root as Root)
    }
  }
  return [...roots]
}

/**
 * Finds the root fiber of every React tree on the page. `reported` tells whether React
 * reports the commits of those trees to one of the hooks.
 */
export function findRoots(
  hooks: readonly CommitHook[],
  doc: Document,
): { fibers: Fiber[]; reported: boolean } {
  const known = new Set(hooks.flatMap(rootsOf))
  const reported = known.size > 0
  const roots = reported ? [...known] : rootsInPage(doc)
  return { fibers: roots.map((root) => root.current as Fiber).filter(Boolean), reported }
}

/** Visits a fiber and everything below it, parents first, until `visit` returns `true`. */
export function walkFibers(root: Fiber, visit: (fiber: Fiber) => boolean): void {
  const stack = [root]
  for (let left = MAX_FIBERS; left && stack.length; left--) {
    const fiber = stack.pop()!
    if (visit(fiber)) return
    if (fiber !== root && fiber.sibling) stack.push(fiber.sibling)
    if (fiber.child) stack.push(fiber.child)
  }
}

/** Returns the current value of every ref a component created with `useRef`. */
export function refValues(fiber: Fiber): unknown[] {
  if (!WITH_HOOKS.has(fiber.tag)) return []
  const values: unknown[] = []
  let hook = fiber.memoizedState as { memoizedState?: unknown; next?: unknown } | null | undefined
  for (let left = MAX_HOOKS; left && hook && typeof hook === 'object'; left--) {
    const state = hook.memoizedState
    if (state && typeof state === 'object' && Object.keys(state).join() === 'current') {
      values.push((state as { current: unknown }).current)
    }
    hook = hook.next as typeof hook
  }
  return values
}

/** Returns the props of a fiber, or an empty object for fibers without any. */
export function propsOf(fiber: Fiber): Record<string, unknown> {
  const props = fiber.memoizedProps
  return props && typeof props === 'object' ? (props as Record<string, unknown>) : {}
}

/** Returns the display name of a component fiber, or an empty string. */
export function componentName(fiber: Fiber): string {
  type Named = { displayName?: string; name?: string; render?: Named; type?: Named }
  const type = fiber.type as Named | null | undefined
  if (!type || typeof type === 'string') return ''
  return type.displayName || type.name || type.render?.name || type.type?.name || ''
}

/** Returns the first DOM element a fiber renders. */
export function firstElement(fiber: Fiber): HTMLElement | undefined {
  let found: HTMLElement | undefined
  walkFibers(fiber, (item) => {
    if (item.tag === HOST) found = item.stateNode as HTMLElement
    return !!found
  })
  return found
}
