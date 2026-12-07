import type {
  CallFunctionOnParams,
  ConsoleAPICalledEvent,
  EvaluateParams,
  EvaluateResult,
  ExceptionThrownEvent,
  GetPropertiesParams,
  GetPropertiesResult,
  RemoteObjectId,
} from './runtime'

/** An object with no keys. Used for methods that take no parameters or return nothing. */
export type Empty = Record<string, never>

/**
 * Registry of every protocol method, keyed by `'Domain.method'`, with its parameter and
 * result types. {@link Session.send} and agent handlers are typed from it.
 *
 * @remarks
 * This interface is open: each domain adds its methods through declaration merging.
 * The built-in DOM, CSS, Overlay, Network, Page, DOMStorage, IndexedDB, CacheStorage and
 * Storage domains are merged in by this package. Plugins add their own the same way.
 *
 * Every domain listed in an agent domain's `names` accepts `Domain.enable` and
 * `Domain.disable` even without declaring them, but declaring them here is what lets a
 * client call them with type checking.
 *
 * @example
 * ```ts
 * declare module '@noah/protocol' {
 *   interface ProtocolMethods {
 *     'Todo.enable': { params: Empty; result: Empty }
 *     'Todo.list': { params: { done?: boolean }; result: { items: string[] } }
 *   }
 * }
 * ```
 *
 * @see {@link ProtocolEvents}
 */
export interface ProtocolMethods {
  /**
   * Starts sending `Runtime.consoleAPICalled` and `Runtime.exceptionThrown` to this client.
   * The agent first replays the buffered console entries (up to the last 1000).
   */
  'Runtime.enable': { params: Empty; result: Empty }
  /** Stops sending Runtime events to this client. */
  'Runtime.disable': { params: Empty; result: Empty }
  /**
   * Evaluates an expression in the page's global scope.
   * Exceptions are returned in the result rather than rejecting the request.
   */
  'Runtime.evaluate': { params: EvaluateParams; result: EvaluateResult }
  /** Calls a function with `this` bound to a remote object, like CDP's `Runtime.callFunctionOn`. */
  'Runtime.callFunctionOn': { params: CallFunctionOnParams; result: EvaluateResult }
  /** Lists the properties of a remote object. Fails when the object id was released. */
  'Runtime.getProperties': { params: GetPropertiesParams; result: GetPropertiesResult }
  /** Releases one object handle. Unknown ids are ignored. */
  'Runtime.releaseObject': { params: { objectId: RemoteObjectId }; result: Empty }
  /** Releases every handle in a group, such as `'console'` or a UI's own group. */
  'Runtime.releaseObjectGroup': { params: { objectGroup: string }; result: Empty }
  /**
   * Forgets the buffered console entries and releases the `'console'` object group, which
   * also invalidates `Runtime.evaluate` results that used the default group.
   */
  'Runtime.discardConsoleEntries': { params: Empty; result: Empty }
}

/**
 * Registry of every protocol event, keyed by `'Domain.event'`, with its payload type.
 * {@link Session.on} and the agent's `emit` are typed from it.
 *
 * @remarks
 * Open for declaration merging, like {@link ProtocolMethods}. Events reach a client only
 * after it has called `Domain.enable` for the event's domain.
 *
 * @example
 * ```ts
 * declare module '@noah/protocol' {
 *   interface ProtocolEvents {
 *     'Todo.added': { item: string }
 *   }
 * }
 * ```
 */
export interface ProtocolEvents {
  /** A `console` method was called on the page. */
  'Runtime.consoleAPICalled': ConsoleAPICalledEvent
  /** An uncaught error or unhandled promise rejection happened on the page. */
  'Runtime.exceptionThrown': ExceptionThrownEvent
  /**
   * CDP's signal that the page's JavaScript contexts were destroyed.
   * The built-in agent does not currently emit it.
   */
  'Runtime.executionContextsCleared': Empty
}

/** Any known method name, such as `'Runtime.evaluate'`. */
export type MethodName = keyof ProtocolMethods
/** Any known event name, such as `'Runtime.consoleAPICalled'`. */
export type EventName = keyof ProtocolEvents
/** Parameter type of a method. */
export type ParamsOf<M extends MethodName> = ProtocolMethods[M]['params']
/** Result type of a method. */
export type ResultOf<M extends MethodName> = ProtocolMethods[M]['result']

/** A method call sent from a client to the agent. */
export interface RequestMessage<M extends MethodName = MethodName> {
  /** Positive id chosen by the sender. The response carries the same id. */
  id: number
  method: M
  params: ParamsOf<M>
}

/**
 * The agent's reply to a {@link RequestMessage}. Exactly one of `result` and `error` is set.
 *
 * @see {@link ErrorCode}
 */
export interface ResponseMessage<M extends MethodName = MethodName> {
  /** Id of the request this answers. */
  id: number
  /** The method's result. Handlers that return nothing produce `{}`. */
  result?: ResultOf<M>
  /** Failure, with a JSON-RPC style code from {@link ErrorCode}. */
  error?: { code: number; message: string }
}

/** A notification pushed from the agent to a client. It has no `id`. */
export interface EventMessage<E extends EventName = EventName> {
  method: E
  params: ProtocolEvents[E]
}

/** Anything that travels over a {@link Transport}. Use {@link isRequest}, {@link isResponse} and {@link isEvent} to tell them apart. */
export type Message = RequestMessage | ResponseMessage | EventMessage

/**
 * Error codes used in {@link ResponseMessage.error} and {@link ProtocolError.code}.
 * They follow JSON-RPC 2.0.
 */
export const ErrorCode = {
  /** No domain on the agent handles the method. */
  MethodNotFound: -32601,
  /** Reserved for invalid parameters. The built-in agent does not currently produce it. */
  InvalidParams: -32602,
  /** The handler threw or rejected; the message is the error's `message`. Also used when a session closes with requests in flight. */
  ServerError: -32000,
} as const

/**
 * Whether a message is a {@link RequestMessage} (has both `id` and `method`).
 *
 * @param message - Message received from a transport.
 * @returns `true` for requests.
 */
export function isRequest(message: Message): message is RequestMessage {
  return 'id' in message && 'method' in message
}

/**
 * Whether a message is a {@link ResponseMessage} (has an `id` but no `method`).
 *
 * @param message - Message received from a transport.
 * @returns `true` for responses.
 */
export function isResponse(message: Message): message is ResponseMessage {
  return 'id' in message && !('method' in message)
}

/**
 * Whether a message is an {@link EventMessage} (has no `id`).
 *
 * @param message - Message received from a transport.
 * @returns `true` for events.
 */
export function isEvent(message: Message): message is EventMessage {
  return !('id' in message)
}

/**
 * Domain part of a method or event name.
 *
 * @param method - A dotted name such as `'DOM.getDocument'`.
 * @returns The text before the first dot, such as `'DOM'`.
 *
 * @remarks
 * The name must contain a dot; for a name without one the result is the name minus its
 * last character.
 *
 * @example
 * ```ts
 * domainOf('Network.requestWillBeSent') // 'Network'
 * ```
 */
export function domainOf(method: string): string {
  return method.slice(0, method.indexOf('.'))
}
