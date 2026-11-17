import { domainOf, ErrorCode, isRequest } from '@noah/protocol'
import type {
  EventName,
  Message,
  MethodName,
  ParamsOf,
  ProtocolEvents,
  ResultOf,
  Transport,
} from '@noah/protocol'
import type { AgentEvent, Domain, DomainContext, DomainFactory } from './domain'
import { domDomain } from './domains/dom'
import { networkDomain } from './domains/network'
import { pageDomain } from './domains/page'
import { runtimeDomain } from './domains/runtime'
import { storageDomain } from './domains/storage'
import { ObjectStore } from './object-store'

export interface AgentOptions {
  target?: typeof globalThis
  domains?: DomainFactory[]
}

export interface Agent {
  readonly store: ObjectStore
  connect(transport: Transport): () => void
  call<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
  dispose(): void
}

export const defaultDomains: DomainFactory[] = [
  runtimeDomain,
  domDomain,
  networkDomain,
  storageDomain,
  pageDomain,
]

interface Connection {
  transport: Transport
  enabled: Set<string>
}

type AnyHandler = (params: unknown) => unknown

function errorMessage(error: unknown): string {
  return String((error as Error)?.message ?? error)
}

export function createAgent(options: AgentOptions = {}): Agent {
  const target = options.target ?? globalThis
  const store = new ObjectStore()
  const connections = new Set<Connection>()
  const handlers = new Map<string, AnyHandler>()
  const owners = new Map<string, Domain>()
  const cleanups: Array<() => void> = []

  const emit = <E extends EventName>(method: E, params: ProtocolEvents[E]) => {
    const name = domainOf(method)
    connections.forEach((connection) => {
      if (connection.enabled.has(name)) connection.transport.send({ method, params } as Message)
    })
  }

  const call = <M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>> => {
    const handler = handlers.get(method)
    if (!handler) return Promise.reject(new Error(`'${method}' wasn't found`))
    return new Promise((resolve) => resolve(handler(params ?? {}) as ResultOf<M>))
  }

  const context: DomainContext = { target, store, emit, call }
  const domains = (options.domains ?? defaultDomains).map((factory) => factory(context))

  for (const domain of domains) {
    for (const name of domain.names) owners.set(name, domain)
    for (const [method, handler] of Object.entries(domain.handlers)) {
      handlers.set(method, handler as AnyHandler)
    }
  }
  for (const domain of domains) {
    const cleanup = domain.install?.()
    if (cleanup) cleanups.push(cleanup)
  }

  const toggle = (connection: Connection, method: string): boolean => {
    const dot = method.indexOf('.')
    const name = method.slice(0, dot)
    const action = method.slice(dot + 1)
    if (action !== 'enable' && action !== 'disable') return false
    const domain = owners.get(name)
    if (!domain) return false
    if (action === 'enable' && !connection.enabled.has(name)) {
      connection.enabled.add(name)
      domain.onEnable?.(name)
      domain
        .replay?.(name)
        .forEach((event: AgentEvent) => connection.transport.send(event as Message))
    } else if (action === 'disable' && connection.enabled.has(name)) {
      connection.enabled.delete(name)
      domain.onDisable?.(name)
    }
    return true
  }

  return {
    store,
    call,
    connect(transport) {
      const connection: Connection = { transport, enabled: new Set() }
      connections.add(connection)
      const unlisten = transport.listen((message: Message) => {
        if (!isRequest(message)) return
        const { id, method } = message
        const reply = (result: unknown) => transport.send({ id, result } as Message)
        const fail = (code: number, text: string) =>
          transport.send({ id, error: { code, message: text } })
        if (toggle(connection, method) && !handlers.has(method)) return reply({})
        const handler = handlers.get(method)
        if (!handler) return fail(ErrorCode.MethodNotFound, `'${method}' wasn't found`)
        new Promise((resolve) => resolve(handler(message.params ?? {}))).then(
          (result) => reply(result ?? {}),
          (error) => fail(ErrorCode.ServerError, errorMessage(error)),
        )
      })
      return () => {
        unlisten()
        connections.delete(connection)
      }
    },
    dispose() {
      connections.clear()
      cleanups.splice(0).forEach((cleanup) => cleanup())
      domains.forEach((domain) => domain.dispose?.())
      store.clear()
    },
  }
}
