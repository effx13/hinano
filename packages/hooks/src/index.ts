import { HOOKS_KEY } from '@noah/plugin-kit'
import { preactHook } from './preact'
import { reactHook } from './react'
import { reduxHook } from './redux'
import { solidHook } from './solid'
import { svelteHook } from './svelte'
import { threeHook } from './three'
import type { HookDefinition, HookHandle } from './types'
import { vueHook } from './vue'

export type { HookDefinition, HookHandle } from './types'
export type { ReactFiberRoot, ReactHookHandle, ReactHookTarget, ReactStubHook } from './react'

export const hookDefinitions: readonly HookDefinition[] = [
  reactHook,
  preactHook,
  vueHook,
  reduxHook,
  svelteHook,
  threeHook,
  solidHook,
]

export type HookRegistry = Record<string, HookHandle>

export interface InstallHooksOptions {
  include?: readonly string[]
  exclude?: readonly string[]
  target?: typeof globalThis
}

function registryOf(target: typeof globalThis): HookRegistry {
  const host = target as unknown as Record<typeof HOOKS_KEY, HookRegistry | undefined>
  return host[HOOKS_KEY] || (host[HOOKS_KEY] = {})
}

export function installHooks(options: InstallHooksOptions = {}): HookRegistry {
  const target = options.target ?? globalThis
  const registry = registryOf(target)
  for (const definition of hookDefinitions) {
    if (registry[definition.id]) continue
    if (options.include && !options.include.includes(definition.id)) continue
    if (options.exclude?.includes(definition.id)) continue
    try {
      const handle = definition.install(target)
      if (handle) registry[definition.id] = handle
    } catch {}
  }
  return registry
}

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
