import { ErrorCode, isEvent, isResponse } from './messages'
import type {
  EventName,
  MethodName,
  ParamsOf,
  ProtocolEvents,
  RequestMessage,
  ResultOf,
} from './messages'
import type { Transport } from './transport'

/**
 * Rejection reason of {@link Session.send} when the agent answered with an error or the
 * session was closed.
 *
 * @example
 * ```ts
 * const hasElements = await session.send('DOM.enable', {}).then(
 *   () => true,
 *   (error) => !(error instanceof ProtocolError && error.code === ErrorCode.MethodNotFound),
 * )
 * ```
 */
export class ProtocolError extends Error {
  /**
   * A code from {@link ErrorCode}: `MethodNotFound` when no domain handles the method,
   * `ServerError` when the handler threw or the session closed.
   */
  readonly code: number

  /**
   * @param code - Error code, usually one of {@link ErrorCode}.
   * @param message - Error text reported by the agent.
   */
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

/**
 * Callback for one protocol event, receiving its payload.
 *
 * @remarks Not to be confused with the DOM's global `EventListener` type.
 */
export type EventListener<E extends EventName> = (params: ProtocolEvents[E]) => void

/**
 * Client side of the protocol: sends typed requests to an agent and receives its events.
 *
 * Plugins get one as `context.session`; standalone code creates one with
 * {@link createSession}.
 *
 * @example
 * ```ts
 * const off = session.on('Runtime.consoleAPICalled', ({ type, args }) => {
 *   appendLine(type, args.map((arg) => arg.description ?? String(arg.value)))
 * })
 * await session.send('Runtime.enable', {})
 * ```
 */
export interface Session {
  /**
   * Calls a protocol method on the agent.
   *
   * @param method - Method name, such as `'Runtime.evaluate'`.
   * @param params - Parameters for the method. Pass `{}` for methods that take none.
   * @returns A promise for the method's result.
   *
   * @remarks
   * The promise rejects with a {@link ProtocolError} when the agent reports an error or the
   * session is closed first. There is no timeout: if nothing answers (no agent connected,
   * or the request was sent after {@link Session.close}), the promise never settles.
   *
   * @example
   * ```ts
   * const { result, exceptionDetails } = await session.send('Runtime.evaluate', {
   *   expression: 'location.href',
   *   returnByValue: true,
   * })
   * if (!exceptionDetails) showUrl(result.value as string)
   * ```
   */
  send<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
  /**
   * Subscribes to a protocol event.
   *
   * @param event - Event name, such as `'Network.requestWillBeSent'`.
   * @param listener - Called with the event payload every time the event arrives.
   * @returns A function that removes this listener.
   *
   * @remarks
   * The agent only sends a domain's events after `Domain.enable` has been called on this
   * session. Enabling replays buffered history (console entries, recorded requests) before
   * the `enable` request resolves, so subscribe first and enable afterwards to see it.
   * Adding the same function twice registers it once. A listener that throws stops the
   * remaining listeners for that message.
   *
   * @example
   * ```ts
   * const off = session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
   *   updateRow(requestId, { size: encodedDataLength })
   * })
   * await session.send('Network.enable', {})
   * off()
   * ```
   */
  on<E extends EventName>(event: E, listener: EventListener<E>): () => void
  /**
   * Detaches from the transport, removes every event listener and rejects pending requests
   * with a {@link ProtocolError} (`ServerError`, message `'closed'`).
   *
   * @remarks
   * The transport itself is left open, and the agent is not told: domains this session
   * enabled stay enabled on the agent side. Send `Domain.disable` first if that matters.
   */
  close(): void
}

interface Pending {
  resolve(value: unknown): void
  reject(reason: unknown): void
}

/**
 * Creates a client {@link Session} on top of a transport.
 *
 * @param transport - The client end of a transport whose other end is connected to an
 * agent with `agent.connect`.
 * @returns A session that starts listening immediately. Request ids start at 1.
 *
 * @example
 * ```ts
 * import { createAgent } from '@hinano/plugin-kit/agent'
 * import { createMemoryTransportPair, createSession } from '@hinano/plugin-kit/protocol'
 *
 * const [clientEnd, agentEnd] = createMemoryTransportPair()
 * createAgent().connect(agentEnd)
 * const session = createSession(clientEnd)
 *
 * session.on('Runtime.consoleAPICalled', (event) => render(event))
 * await session.send('Runtime.enable', {})
 * ```
 *
 * @see {@link createMemoryTransportPair}
 */
export function createSession(transport: Transport): Session {
  let nextId = 1
  const pending = new Map<number, Pending>()
  const listeners = new Map<string, Set<(params: unknown) => void>>()

  const unlisten = transport.listen((message) => {
    if (isResponse(message)) {
      const entry = pending.get(message.id)
      if (!entry) return
      pending.delete(message.id)
      if (message.error) entry.reject(new ProtocolError(message.error.code, message.error.message))
      else entry.resolve(message.result)
    } else if (isEvent(message)) {
      listeners.get(message.method)?.forEach((listener) => listener(message.params))
    }
  })

  return {
    send(method, params) {
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve: resolve as Pending['resolve'], reject })
        transport.send({ id, method, params } as RequestMessage)
      })
    },
    on(event, listener) {
      let set = listeners.get(event)
      if (!set) listeners.set(event, (set = new Set()))
      const fn = listener as (params: unknown) => void
      set.add(fn)
      return () => set.delete(fn)
    },
    close() {
      unlisten()
      pending.forEach((entry) => entry.reject(new ProtocolError(ErrorCode.ServerError, 'closed')))
      pending.clear()
      listeners.clear()
    },
  }
}
