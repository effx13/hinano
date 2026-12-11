import type { EventName, MethodName, ParamsOf, ProtocolEvents, ResultOf } from '@hinano/protocol'
import type { ObjectStore } from './object-store'

/** A protocol event as a domain stores and replays it. */
export interface AgentEvent<E extends EventName = EventName> {
  /** Event name, such as `'Runtime.consoleAPICalled'`. */
  method: E
  /** Event payload. */
  params: ProtocolEvents[E]
}

/** What the agent hands to a {@link DomainFactory}. */
export interface DomainContext {
  /** The page's global object (`AgentOptions.target`). Prefer it over the bare `window`. */
  readonly target: typeof globalThis
  /** Object store shared by all domains. Register values here to hand out `objectId`s. */
  readonly store: ObjectStore
  /**
   * Sends an event to every connection that enabled the event's domain.
   *
   * @param method - Event name. Its domain must be in some installed domain's `names`,
   * otherwise no connection can enable it and the event goes nowhere.
   * @param params - Event payload.
   *
   * @remarks
   * Events are not buffered. To let late clients catch up, keep the events yourself and
   * return them from {@link Domain.replay}.
   */
  emit<E extends EventName>(method: E, params: ProtocolEvents[E]): void
  /**
   * Calls another installed domain's handler, as {@link Agent.call} does.
   *
   * @param method - Method name.
   * @param params - Method parameters.
   * @returns The handler's result. Rejects with an `Error` when no handler exists.
   */
  call<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
}

/**
 * Implementation of one protocol method. It may return the result or a promise for it.
 * Throwing or rejecting makes the agent answer with `ErrorCode.ServerError` and the error's
 * message.
 */
export type MethodHandler<M extends MethodName> = (
  params: ParamsOf<M>,
) => ResultOf<M> | Promise<ResultOf<M>>

/** Method handlers of a domain, keyed by full method name such as `'Todo.list'`. */
export type DomainHandlers = { [M in MethodName]?: MethodHandler<M> }

/**
 * A page-side protocol domain: a group of method handlers plus lifecycle hooks.
 *
 * @see {@link defineDomain}
 */
export interface Domain {
  /**
   * Protocol domain names this domain owns, such as `['DOM', 'CSS', 'Overlay']`.
   *
   * @remarks
   * For each name the agent answers `Name.enable` and `Name.disable` automatically, calls
   * {@link Domain.onEnable}, {@link Domain.replay} and {@link Domain.onDisable}, and routes
   * `Name.*` events to the connections that enabled it. A domain with an empty list can
   * still handle methods but can never deliver events. When two installed domains claim the
   * same name, the one installed last owns it.
   */
  readonly names: readonly string[]
  /** Method handlers. Methods not listed here answer `MethodNotFound`. */
  readonly handlers: DomainHandlers
  /**
   * Called once, right after the domain is installed and before any client can enable it.
   * Patch globals or add listeners here.
   *
   * @returns An optional cleanup, run when the domain is released.
   */
  install?(): void | (() => void)
  /**
   * Returns past events to send to a connection that just enabled `name`, before the enable
   * request is answered. Use it to show history, such as console entries logged before the
   * devtools opened.
   *
   * @param name - The domain name being enabled.
   * @returns The events, in the order they should be delivered.
   */
  replay?(name: string): AgentEvent[]
  /**
   * Called each time a connection enables `name`. With several connections it runs once per
   * connection, so count them if you start work on the first one.
   *
   * @param name - The domain name being enabled.
   */
  onEnable?(name: string): void
  /**
   * Called when a connection sends `name.disable` after enabling it.
   *
   * @param name - The domain name being disabled.
   *
   * @remarks
   * It is not called when a connection disconnects or when the domain is released; use
   * {@link Domain.dispose} for final cleanup.
   */
  onDisable?(name: string): void
  /** Called when the domain is released or the agent is disposed, after the `install` cleanup. */
  dispose?(): void
}

/** Builds a {@link Domain} for an agent. Called once per agent that installs it. */
export interface DomainFactory {
  (context: DomainContext): Domain
  /**
   * Stable identity used by `agent.use()` to skip a domain that is already installed. Set it
   * with the second argument of {@link defineDomain} when the same domain can reach the page
   * from two bundles, such as the script-tag boot bundle and its lazily loaded UI.
   */
  readonly key?: string
}

/**
 * Declares a page-side protocol domain.
 *
 * It returns the factory unchanged; the point is type inference, so each handler's
 * `params` and return value are checked against {@link ProtocolMethods}. Install the result
 * with `createAgent({ domains })`, `agent.use()`, or a plugin's `agent` field.
 *
 * @param factory - Builds the domain from the agent's {@link DomainContext}.
 * @param key - Optional stable identity. `agent.use()` deduplicates by it when set, and by the
 * factory reference otherwise.
 * @returns The same factory, with `key` attached when given.
 *
 * @example
 * ```ts
 * import { defineDomain } from '@hinano/plugin-kit/agent'
 * import type { AgentEvent } from '@hinano/plugin-kit/agent'
 *
 * declare module '@hinano/plugin-kit/protocol' {
 *   interface ProtocolMethods {
 *     'Todo.enable': { params: Record<string, never>; result: Record<string, never> }
 *     'Todo.disable': { params: Record<string, never>; result: Record<string, never> }
 *     'Todo.add': { params: { text: string }; result: { id: number } }
 *   }
 *   interface ProtocolEvents {
 *     'Todo.added': { id: number; text: string }
 *   }
 * }
 *
 * export const todoDomain = defineDomain(({ emit }) => {
 *   const history: AgentEvent<'Todo.added'>[] = []
 *   let nextId = 1
 *
 *   return {
 *     names: ['Todo'],
 *     replay: () => history.slice(),
 *     dispose: () => {
 *       history.length = 0
 *     },
 *     handlers: {
 *       'Todo.add': ({ text }) => {
 *         const id = nextId++
 *         const event: AgentEvent<'Todo.added'> = { method: 'Todo.added', params: { id, text } }
 *         history.push(event)
 *         emit(event.method, event.params)
 *         return { id }
 *       },
 *     },
 *   }
 * })
 * ```
 *
 * On the UI side, the augmented types make the domain available on any session:
 *
 * ```ts
 * session.on('Todo.added', ({ text }) => addRow(text))
 * await session.send('Todo.enable', {})
 * await session.send('Todo.add', { text: 'Ship JSDoc' })
 * ```
 */
export function defineDomain(factory: DomainFactory, key?: string): DomainFactory {
  if (key) Object.defineProperty(factory, 'key', { value: key })
  return factory
}
