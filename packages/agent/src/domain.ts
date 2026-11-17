import type { EventName, MethodName, ParamsOf, ProtocolEvents, ResultOf } from '@noah/protocol'
import type { ObjectStore } from './object-store'

export interface AgentEvent<E extends EventName = EventName> {
  method: E
  params: ProtocolEvents[E]
}

export interface DomainContext {
  readonly target: typeof globalThis
  readonly store: ObjectStore
  emit<E extends EventName>(method: E, params: ProtocolEvents[E]): void
  call<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
}

export type MethodHandler<M extends MethodName> = (
  params: ParamsOf<M>,
) => ResultOf<M> | Promise<ResultOf<M>>

export type DomainHandlers = { [M in MethodName]?: MethodHandler<M> }

export interface Domain {
  readonly names: readonly string[]
  readonly handlers: DomainHandlers
  install?(): void | (() => void)
  replay?(name: string): AgentEvent[]
  onEnable?(name: string): void
  onDisable?(name: string): void
  dispose?(): void
}

export type DomainFactory = (context: DomainContext) => Domain

export function defineDomain(factory: DomainFactory): DomainFactory {
  return factory
}
