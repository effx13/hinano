import type {
  CommandRegistry,
  EventBus,
  ExtensionRegistry,
  HinanoEvents,
  HinanoExtensionPoints,
  HinanoServices,
  ServiceRegistry,
} from '@hinano/plugin-kit'
import { createEmitter } from '@hinano/plugin-kit'

type AnyFn = (...args: unknown[]) => unknown

export function createEventBus(): EventBus & { clear(): void } {
  const emitter = createEmitter<Record<string, unknown>>()

  return {
    emit: (type, payload) => emitter.emit(type, payload),
    on: (type, listener) => emitter.on(type, listener as (payload: unknown) => void),
    clear: () => emitter.clear(),
  }
}

export function createCommandRegistry(): CommandRegistry {
  const handlers = new Map<string, AnyFn>()
  const waiting = new Map<string, Array<() => void>>()

  return {
    register(id, handler) {
      handlers.set(id, handler as AnyFn)
      waiting.get(id)?.forEach((resume) => resume())
      waiting.delete(id)

      return () => {
        if (handlers.get(id) === handler) handlers.delete(id)
      }
    },

    has: (id) => handlers.has(id),

    async execute(id, ...args): Promise<never> {
      if (!handlers.has(id)) {
        await new Promise<void>((resolve) => {
          const list = waiting.get(id) ?? []
          list.push(resolve)
          waiting.set(id, list)
        })
      }

      return (await handlers.get(id)!(...args)) as never
    },
  }
}

export function createServiceRegistry(): ServiceRegistry {
  const services = new Map<string, unknown>()
  const waiting = new Map<string, Array<(service: unknown) => void>>()

  return {
    provide(id, service) {
      services.set(id, service)
      waiting.get(id)?.forEach((resolve) => resolve(service))
      waiting.delete(id)

      return () => {
        if (services.get(id) === service) services.delete(id)
      }
    },

    get: (id) => services.get(id) as HinanoServices[typeof id] | undefined,

    wait(id) {
      if (services.has(id)) return Promise.resolve(services.get(id) as HinanoServices[typeof id])

      return new Promise((resolve) => {
        const list = waiting.get(id) ?? []
        list.push(resolve as (service: unknown) => void)
        waiting.set(id, list)
      })
    },
  }
}

export function createExtensionRegistry(): ExtensionRegistry {
  const points = new Map<string, unknown[]>()
  const listeners = new Map<string, Set<(items: unknown[]) => void>>()

  const notify = (point: string) => {
    const items = points.get(point) ?? []
    listeners.get(point)?.forEach((listener) => listener(items.slice()))
  }

  return {
    contribute(point, contribution) {
      points.set(point, (points.get(point) ?? []).concat(contribution))
      notify(point)

      return () => {
        points.set(
          point,
          (points.get(point) ?? []).filter((item) => item !== contribution),
        )
        notify(point)
      }
    },

    list: (point) =>
      (points.get(point) ?? []).slice() as Array<HinanoExtensionPoints[typeof point]>,

    subscribe(point, listener) {
      let set = listeners.get(point)
      if (!set) listeners.set(point, (set = new Set()))
      const fn = listener as (items: unknown[]) => void
      set.add(fn)

      return () => set.delete(fn)
    },
  }
}

export type { HinanoEvents }
