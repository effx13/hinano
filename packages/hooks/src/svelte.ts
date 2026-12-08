import type { HookDefinition, HookHandle } from './types'

const MAX = 2000

/** A Svelte 3 or 4 component instance, as announced by development builds. */
export interface SvelteLegacyComponent {
  $$: { fragment?: unknown; ctx?: unknown[]; props?: Record<string, number> } | null
  $capture_state?(): Record<string, unknown>
  $inject_state?(state: Record<string, unknown>): void
  constructor: { name?: string }
}

/** Handle of the `svelte` early hook, from `context.hook('svelte')`. */
export interface SvelteHookHandle extends HookHandle {
  /**
   * Svelte 3 and 4 components created since hinano loaded, from the
   * `SvelteRegisterComponent` events their development builds send. Destroyed ones are
   * dropped as they are found. Svelte 5 needs no hook: its development build tags DOM
   * elements with their component.
   */
  legacy(): SvelteLegacyComponent[]
}

export const svelteHook: HookDefinition<SvelteHookHandle> = {
  id: 'svelte',
  install(target) {
    if (typeof target.addEventListener !== 'function') return undefined
    const components: SvelteLegacyComponent[] = []

    target.addEventListener('SvelteRegisterComponent', (event) => {
      const component = (event as CustomEvent<{ component?: SvelteLegacyComponent }>).detail
        ?.component
      if (!component) return
      components.push(component)
      if (components.length > MAX) components.shift()
    })

    const host = target as unknown as { __svelte?: { v?: Set<string> } }
    return {
      detected: () => components.length > 0 || !!host.__svelte?.v?.size,
      legacy() {
        for (let i = components.length - 1; i >= 0; i--) {
          if (!components[i]!.$$?.fragment) components.splice(i, 1)
        }
        return components.slice()
      },
    }
  },
}
