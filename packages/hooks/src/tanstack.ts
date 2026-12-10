import type { HookDefinition, HookHandle } from './types'

/** What a TanStack Form instance reports about itself through the TanStack devtools event bus. */
export interface TanstackFormEvent {
  /** `form-devtools:` followed by `form-api`, `form-state`, `form-submission` or `form-unmounted`. */
  readonly type: string
  /** Always `form-devtools`. */
  readonly pluginId: string
  /** The form's id, plus the fields that belong to `type`. */
  readonly payload: {
    readonly id: string
    readonly submissionAttempt?: number
    readonly [key: string]: unknown
  }
}

/** Handle of the `tanstack-form` early hook, from `context.hook('tanstack-form')`. */
export interface TanstackFormHookHandle extends HookHandle {
  /**
   * The DOM events forms sent, oldest first: the latest state (or unmount) of each form and its
   * last 20 submissions. At most 99 in total. Live events reach the event target
   * (normally `window`) as `tanstack-dispatch-event`.
   */
  readonly events: ReadonlyMap<string, CustomEvent<TanstackFormEvent>>
}

export const tanstackFormHook: HookDefinition<TanstackFormHookHandle> = {
  id: 'tanstack-form',
  install(target) {
    const bus =
      (target as unknown as { __TANSTACK_EVENT_TARGET__?: Window }).__TANSTACK_EVENT_TARGET__ ||
      target
    const events = new Map<string, CustomEvent<TanstackFormEvent>>()

    // Forms queue their events for 5 s. Answering late leaves TanStack Devtools time to start first.
    bus.addEventListener('tanstack-connect', () => {
      setTimeout(() => bus.dispatchEvent(new Event('tanstack-connect-success')), 3e3)
    })
    bus.addEventListener('tanstack-dispatch-event', (event) => {
      const { pluginId, payload } = (event as CustomEvent<TanstackFormEvent>).detail
      if (pluginId !== 'form-devtools') return
      const key = payload.id + (payload.submissionAttempt! % 20)
      events.delete(key)
      events.set(key, event as CustomEvent)
      if (events.size > 99) events.delete(events.keys().next().value!)
    })

    return { events, detected: () => events.size > 0 }
  },
}
