import type { Message } from './messages'

export type MessageListener = (message: Message) => void

export interface Transport {
  send(message: Message): void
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

export function createMemoryTransportPair(): [Transport, Transport] {
  const left = new Set<MessageListener>()
  const right = new Set<MessageListener>()
  return [endpoint(right, left), endpoint(left, right)]
}
