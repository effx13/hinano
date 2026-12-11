import { domainOf, ErrorCode, isRequest } from '@hinano/protocol'
import type {
  EventName,
  Message,
  MethodName,
  ParamsOf,
  ProtocolEvents,
  ResultOf,
  Transport,
} from '@hinano/protocol'
import type { AgentEvent, Domain, DomainContext, DomainFactory } from './domain'
import { runtimeDomain } from './domains/runtime'
import { ObjectStore } from './object-store'

/** Options for {@link createAgent}. */
export interface AgentOptions {
  /**
   * The global object domains inspect and patch, handed to them as `context.target`. Pass a
   * same-origin iframe's `contentWindow` to inspect that frame instead.
   *
   * @remarks
   * `Runtime.evaluate` and `Runtime.callFunctionOn` always run in the agent's own realm,
   * whatever the target.
   * @default globalThis
   */
  target?: typeof globalThis
  /**
   * Domains to install at creation, in order. Replaces the defaults rather than adding to
   * them, so include {@link runtimeDomain} (or spread {@link defaultDomains}) to keep the
   * console. More domains can be added later with {@link Agent.use}.
   * @default defaultDomains
   */
  domains?: DomainFactory[]
}

/**
 * The page-side end of the protocol. It hosts domains, answers requests from any number of
 * connected clients and routes domain events to the clients that enabled them.
 *
 * @see {@link createAgent}
 */
export interface Agent {
  /** The object store shared by every domain, also available to them as `context.store`. */
  readonly store: ObjectStore
  /**
   * Starts serving a client over a transport. Each connection keeps its own set of enabled
   * domains.
   *
   * @param transport - The agent end of a transport whose other end has a {@link Session}.
   * @returns A function that stops serving this connection.
   *
   * @remarks
   * For every request the agent:
   * - answers `Domain.enable` / `Domain.disable` itself for any domain listed in an installed
   *   domain's `names`. Enabling calls the domain's `onEnable`, then sends its `replay`
   *   events to this connection only, then replies. If the domain also has a handler for the
   *   method, that handler runs after the bookkeeping and its result is the reply.
   * - replies with `MethodNotFound` when no installed domain handles the method.
   * - otherwise runs the handler and replies with its result (`{}` when it returns nothing),
   *   or with `ServerError` and the error's message when it throws or rejects.
   *
   * Disconnecting calls `onDisable` for every domain this connection still had enabled.
   *
   * @example
   * ```ts
   * const disconnect = agent.connect(agentEnd)
   * disconnect()
   * ```
   */
  connect(transport: Transport): () => void
  /**
   * Invokes a method handler directly, without a transport or a connection.
   *
   * @param method - Method name.
   * @param params - Method parameters.
   * @returns The handler's result.
   *
   * @remarks
   * `Domain.enable` and `Domain.disable` are not handled here unless a domain defines a
   * handler for them. The promise rejects with a plain `Error` (not a `ProtocolError`) when
   * no handler exists, and with the handler's own error when it throws.
   *
   * @example
   * ```ts
   * const { result } = await agent.call('Runtime.evaluate', { expression: 'document.title' })
   * ```
   */
  call<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
  /**
   * Installs a domain: calls the factory, registers its handlers and runs its `install`.
   *
   * @param factory - The domain factory, usually made with {@link defineDomain}.
   * @returns A function that uninstalls the domain: runs the `install` cleanup, then
   * `dispose`, removes its handlers and marks its names disabled on every connection.
   * Calling it more than once does nothing.
   *
   * @remarks
   * Idempotent per factory (or per `factory.key` when set): using one that is already installed returns the existing
   * release function without calling the factory again. A handler for a method that another
   * domain already handles replaces it, and releasing either domain removes the method.
   *
   * @example
   * ```ts
   * const release = agent.use(todoDomain)
   * release()
   * ```
   */
  use(factory: DomainFactory): () => void
  /**
   * Uninstalls every domain, drops all connections and clears the object store.
   *
   * @remarks
   * Transports are not closed and their listeners stay attached; call the functions
   * returned by {@link Agent.connect} as well to detach completely.
   */
  dispose(): void
}

/**
 * The domains {@link createAgent} installs when `options.domains` is not given:
 * only {@link runtimeDomain}. Panels add theirs through plugins or {@link Agent.use}.
 */
export const defaultDomains: DomainFactory[] = [runtimeDomain]

interface Connection {
  transport: Transport
  enabled: Set<string>
}

type AnyHandler = (params: unknown) => unknown

function errorMessage(error: unknown): string {
  return String((error as Error)?.message ?? error)
}

/**
 * Creates the page-side agent that a devtools {@link Session} talks to.
 *
 * @param options - Target global and initial domains.
 * @returns A running agent. Its domains are installed immediately, so with the default
 * Runtime domain, console calls and uncaught errors are buffered from this point on even
 * before any client connects.
 *
 * @example
 * ```ts
 * import { createAgent, defaultDomains } from '@hinano/plugin-kit/agent'
 * import { createMemoryTransportPair, createSession } from '@hinano/plugin-kit/protocol'
 *
 * const agent = createAgent({ domains: [...defaultDomains, todoDomain] })
 * const [clientEnd, agentEnd] = createMemoryTransportPair()
 * agent.connect(agentEnd)
 *
 * const session = createSession(clientEnd)
 * session.on('Runtime.consoleAPICalled', (event) => renderEntry(event))
 * await session.send('Runtime.enable', {})
 * ```
 *
 * @see {@link defineDomain} to write domains
 */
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
  const domains: Domain[] = []
  const used = new Map<DomainFactory | string, () => void>()

  const use = (factory: DomainFactory): (() => void) => {
    const id = factory.key ?? factory
    const existing = used.get(id)
    if (existing) return existing
    const domain = factory(context)
    domains.push(domain)
    for (const name of domain.names) owners.set(name, domain)
    const methods = Object.entries(domain.handlers)
    for (const [method, handler] of methods) handlers.set(method, handler as AnyHandler)
    const cleanup = domain.install?.()
    const release = () => {
      if (!used.has(id)) return
      used.delete(id)
      cleanup?.()
      domain.dispose?.()
      domains.splice(domains.indexOf(domain), 1)
      for (const name of domain.names) if (owners.get(name) === domain) owners.delete(name)
      for (const [method] of methods) handlers.delete(method)
      connections.forEach((connection) =>
        domain.names.forEach((name) => connection.enabled.delete(name)),
      )
    }
    used.set(id, release)
    return release
  }

  ;(options.domains ?? defaultDomains).forEach(use)
  cleanups.push(() => Array.from(used.values()).forEach((release) => release()))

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
    use,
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
        if (!connections.delete(connection)) return
        connection.enabled.forEach((name) => owners.get(name)?.onDisable?.(name))
        connection.enabled.clear()
      }
    },
    dispose() {
      connections.clear()
      cleanups.splice(0).forEach((cleanup) => cleanup())
      store.clear()
    },
  }
}
