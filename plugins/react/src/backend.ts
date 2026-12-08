import type { ReactFiberRoot, ReactHookTarget, ReactStubHook } from '@hinano/hooks'
import { waitFor } from '@hinano/plugin-kit'
import { activate, createBridge, initialize } from 'react-devtools-inline/backend'
import type { Wall } from './wall'

const KEY = '__REACT_DEVTOOLS_GLOBAL_HOOK__'
const OWNED = '__hinanoOwned'
const CONSOLE_METHODS = ['error', 'warn', 'trace', 'info', 'log', 'debug'] as const

interface Agent {
  shutdown(): void
}

/** The real hook installed by react-devtools (or by the browser extension). */
export interface DevtoolsHook extends ReactHookTarget {
  renderers: Map<number, unknown>
  rendererInterfaces?: Map<number, unknown>
  reactDevtoolsAgent?: Agent | null
  inject(renderer: unknown): number
  getFiberRoots(id: number): Set<ReactFiberRoot>
  sub?(event: string, listener: () => void): () => void
  [OWNED]?: boolean
}

/**
 * How the page's React hook looks before attaching:
 * - `stub`: hinano's stub, upgraded to the real hook on attach.
 * - `owned`: the real hook hinano installed earlier in this page.
 * - `foreign`: another hook (usually the browser extension) with no DevTools connected.
 * - `busy`: another hook that already has a DevTools backend connected.
 * - `none`: no hook at all, so React on this page (if any) loaded before hinano.
 */
export type HookState = 'stub' | 'owned' | 'foreign' | 'busy' | 'none'

type Page = Window & typeof globalThis
type Host = Page & Record<string, unknown>

export function hookState(win: Window, stub: ReactStubHook | undefined): HookState {
  const hook = (win as Host)[KEY] as DevtoolsHook | ReactStubHook | undefined

  if (!hook) return 'none'
  if (hook === stub) return 'stub'
  if ((hook as DevtoolsHook)[OWNED]) return 'owned'
  return (hook as DevtoolsHook).reactDevtoolsAgent ? 'busy' : 'foreign'
}

export interface ReactBackend {
  readonly state: HookState
  readonly hook: DevtoolsHook
  /** Number of React renderers the backend can see. */
  renderers(): number
  /** Calls back when a renderer attaches later, such as a lazily loaded React app. */
  onRenderer(listener: () => void): () => void
  dispose(): void
}

function installRealHook(win: Host, state: HookState): DevtoolsHook {
  if (state === 'stub') delete win[KEY]
  initialize(win)

  const hook = win[KEY] as DevtoolsHook
  Object.defineProperty(hook, OWNED, { value: true })

  return hook
}

// The real hook keeps its own copy of mounted roots; React stopped telling it about
// commits while hinano was detached, so take the stub's view as the truth.
function syncRoots(hook: DevtoolsHook, stub: ReactStubHook): void {
  stub.ids.forEach((realId, stubId) => {
    const real = hook.getFiberRoots(realId)
    const current = stub.roots.get(stubId) ?? new Set()
    real.forEach((root) => current.has(root) || real.delete(root))
    current.forEach((root) => real.add(root))
  })
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * Connects the React DevTools backend in `win` to a frontend over `wall`. The frontend
 * must already be initialized. When the page rendered against hinano's stub, the stub is
 * swapped for the real hook and its renderers and roots are replayed into it.
 */
export async function attachBackend(
  win: Page,
  stub: ReactStubHook | undefined,
  wall: Wall,
): Promise<ReactBackend> {
  const host = win as Host
  const state = hookState(win, stub)
  const consoleBefore = CONSOLE_METHODS.map((method) => win.console[method])

  const hook =
    state === 'stub' || state === 'none'
      ? installRealHook(host, state)
      : (host[KEY] as DevtoolsHook)

  const consoleAfter = CONSOLE_METHODS.map((method) => win.console[method])
  const owned = !!hook[OWNED]

  if (stub && state === 'owned') syncRoots(hook, stub)

  activate(win, { bridge: createBridge(win, wall) })
  const agent = await waitFor(() => hook.reactDevtoolsAgent, { timeout: 10_000, interval: 10 })

  if (stub && owned) {
    const added: number[] = []
    stub.renderers.forEach((renderer, id) => {
      if (stub.ids.has(id)) return
      stub.ids.set(id, hook.inject(renderer))
      added.push(id)
    })

    // The renderer applies component filters in a promise callback; let it run first.
    await tick()

    for (const id of added) {
      stub.roots.get(id)?.forEach((root) => hook.onCommitFiberRoot(stub.ids.get(id)!, root))
    }
    stub.target = hook
  }

  return {
    state,
    hook,
    renderers: () => hook.rendererInterfaces?.size ?? hook.renderers.size,
    onRenderer(listener) {
      return hook.sub?.('renderer-attached', listener) ?? (() => undefined)
    },
    dispose() {
      if (stub && stub.target === hook) stub.target = null
      if (hook.reactDevtoolsAgent === agent) agent.shutdown()

      // installHook wraps console methods for component stacks; undo it unless someone wrapped them since.
      CONSOLE_METHODS.forEach((method, i) => {
        if (consoleAfter[i] !== consoleBefore[i] && win.console[method] === consoleAfter[i]) {
          win.console[method] = consoleBefore[i] as never
        }
      })
    },
  }
}

/** True when the page contains React roots that no hook knows about. */
export function hasUntrackedReact(doc: Document, limit = 5000): boolean {
  if (!doc.body) return false

  const elements = [doc.body, ...Array.from(doc.body.getElementsByTagName('*')).slice(0, limit)]

  for (const element of elements) {
    const keys = Object.keys(element)
    if (keys.some((key) => key.startsWith('__reactContainer$') || key === '_reactRootContainer')) {
      return true
    }
  }
  return false
}
