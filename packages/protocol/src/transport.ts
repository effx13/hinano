import type { Message } from './messages'

/** Callback that receives every message arriving on a {@link Transport}. */
export type MessageListener = (message: Message) => void

/**
 * A bidirectional message channel between a client {@link Session} and an agent.
 *
 * @remarks
 * The protocol layer does not care how messages travel. Use
 * {@link createMemoryTransportPair} when the UI and the agent share a JavaScript realm, or
 * implement this interface over `postMessage`, a `MessageChannel` or a WebSocket to put the
 * devtools UI somewhere else.
 *
 * Implementations should deliver messages in the order they were sent and must not throw
 * from `send`. Messages are plain JSON-compatible objects; a cross-realm transport has to
 * serialize them itself.
 *
 * @example
 * ```ts
 * function portTransport(port: MessagePort): Transport {
 *   port.start()
 *   return {
 *     send: (message) => port.postMessage(message),
 *     listen(listener) {
 *       const onMessage = (event: MessageEvent) => listener(event.data)
 *       port.addEventListener('message', onMessage)
 *       return () => port.removeEventListener('message', onMessage)
 *     },
 *   }
 * }
 * ```
 */
export interface Transport {
  /**
   * Sends a message to the other end.
   *
   * @param message - Request, response or event to deliver.
   */
  send(message: Message): void
  /**
   * Subscribes to messages arriving from the other end.
   *
   * @param listener - Called once per incoming message.
   * @returns A function that removes the listener.
   */
  listen(listener: MessageListener): () => void
}

function endpoint(outbox: Set<MessageListener>, inbox: Set<MessageListener>): Transport {
  return {
    send(message) {
      queueMicrotask(() => outbox.forEach((listener) => listener(message)))
    },
    listen(listener) {
      inbox.add(listener)
      return () => inbox.delete(listener)
    },
  }
}

/**
 * Creates two connected in-memory transports: whatever one end sends, the other end's
 * listeners receive.
 *
 * @returns A `[client, agent]` pair. The two ends are symmetric, so the order only matters
 * by convention.
 *
 * @remarks
 * Delivery is asynchronous (one microtask per message) but keeps send order, so code that
 * sends and then subscribes in the same task still sees the reply. Messages are passed by
 * reference, not cloned: do not mutate a message after sending it. A message sent while the
 * other end has no listener is dropped.
 *
 * @example
 * ```ts
 * import { createAgent } from '@hinano/plugin-kit/agent'
 * import { createMemoryTransportPair, createSession } from '@hinano/plugin-kit/protocol'
 *
 * const [clientEnd, agentEnd] = createMemoryTransportPair()
 * const agent = createAgent()
 * agent.connect(agentEnd)
 * const session = createSession(clientEnd)
 *
 * const { result } = await session.send('Runtime.evaluate', { expression: '1 + 1' })
 * result.value // 2
 * ```
 *
 * @see {@link createSession}
 */
export function createMemoryTransportPair(): [Transport, Transport] {
  const left = new Set<MessageListener>()
  const right = new Set<MessageListener>()
  return [endpoint(right, left), endpoint(left, right)]
}
