import { HOOKS_KEY } from '@hinano/plugin-kit'
import { preactHook } from './preact'
import { reactHook } from './react'
import { reduxHook } from './redux'
import { solidHook } from './solid'
import { svelteHook } from './svelte'
import { tanstackFormHook } from './tanstack'
import { swrHook } from './swr'
import { threeHook } from './three'
import type { HookDefinition, HookHandle } from './types'
import { vueHook } from './vue'

export type { HookDefinition, HookHandle } from './types'
export type { ThreeHookHandle } from './three'
export type { VueHookHandle } from './vue'
export type { PreactHookHandle, PreactRenderer } from './preact'
export type { SolidDev, SolidHookHandle, SolidOwner } from './solid'
export type { SvelteHookHandle, SvelteLegacyComponent } from './svelte'
export type { TanstackFormEvent, TanstackFormHookHandle } from './tanstack'
export type { ReduxEntry, ReduxHookHandle, ReduxStore } from './redux'
export type { SwrCache, SwrHookHandle, SwrMutate } from './swr'
export type { ReactFiberRoot, ReactHookHandle, ReactHookTarget, ReactStubHook } from './react'

/**
 * Every early hook hinano knows about, in install order. Only hooks whose `install` returns a
 * handle end up in the registry; at the moment that is `react`, the others are placeholders.
 */
export const hookDefinitions: readonly HookDefinition[] = [
  reactHook,
  preactHook,
  vueHook,
  reduxHook,
  svelteHook,
  threeHook,
  solidHook,
  tanstackFormHook,
  swrHook,
]

/**
 * Installed hooks keyed by id, stored on `window.__HINANO_HOOKS__`. Read single entries with
 * `getHook(id)` from `@hinano/plugin-kit`.
 */
export type HookRegistry = Record<string, HookHandle>

/** Options for {@link installHooks}. */
export interface InstallHooksOptions {
  /** Only install hooks with these ids. When omitted, every hook is a candidate. */
  include?: readonly string[]
  /** Skip hooks with these ids, even if `include` lists them. */
  exclude?: readonly string[]
  /**
   * Window to install the hooks into, for example an iframe's `contentWindow`.
   *
   * @default globalThis
   */
  target?: typeof globalThis
}

function registryOf(target: typeof globalThis): HookRegistry {
  const host = target as unknown as Record<typeof HOOKS_KEY, HookRegistry | undefined>
  return host[HOOKS_KEY] || (host[HOOKS_KEY] = {})
}

/**
 * Installs early framework hooks so devtools integrations loaded later can still find the
 * app, for example a stand-in `__REACT_DEVTOOLS_GLOBAL_HOOK__` that records React renderers
 * and roots until the React plugin takes over.
 *
 * Hooks only work when installed before the framework initializes, so run this first thing
 * on the page, or import `@hinano/devtools/hooks/auto` as your very first import. `init` from
 * `@hinano/devtools` calls it for you, which is enough when `init` runs before the framework
 * is imported.
 *
 * Safe to call repeatedly: hooks already in the registry are kept, and a hook whose install
 * throws is skipped. `include` and `exclude` values that are not arrays are ignored, so a
 * list restored from storage cannot make it throw.
 *
 * @param options - Which hooks to install and where.
 * @returns The registry, including hooks installed earlier.
 *
 * @remarks
 * If the page already defines `__REACT_DEVTOOLS_GLOBAL_HOOK__`, for example because the React
 * DevTools browser extension is installed, the React hook leaves it alone and only reports
 * detection.
 *
 * @example
 * import { installHooks } from '@hinano/devtools/hooks'
 *
 * installHooks({ include: ['react'] })
 * const { createRoot } = await import('react-dom/client')
 */
export function installHooks(options: InstallHooksOptions = {}): HookRegistry {
  const target = options.target ?? globalThis
  const registry = registryOf(target)
  const include = Array.isArray(options.include) ? options.include : undefined
  const exclude = Array.isArray(options.exclude) ? options.exclude : []
  for (const definition of hookDefinitions) {
    if (registry[definition.id]) continue
    if (include && !include.includes(definition.id)) continue
    if (exclude.includes(definition.id)) continue
    try {
      const handle = definition.install(target)
      if (handle) registry[definition.id] = handle
    } catch {}
  }
  return registry
}

/**
 * Returns the ids of installed hooks that have seen their framework on this page.
 *
 * @param target - Window whose registry is read.
 * @returns Hook ids, such as `['react']`. Empty when no hooks are installed.
 */
export function detectedHooks(target: typeof globalThis = globalThis): string[] {
  const registry = registryOf(target)
  return Object.keys(registry).filter((id) => {
    try {
      return registry[id]!.detected()
    } catch {
      return false
    }
  })
}
