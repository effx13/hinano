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

export class ProtocolError extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

export type EventListener<E extends EventName> = (params: ProtocolEvents[E]) => void

export interface Session {
  send<M extends MethodName>(method: M, params: ParamsOf<M>): Promise<ResultOf<M>>
  on<E extends EventName>(event: E, listener: EventListener<E>): () => void
  close(): void
}

interface Pending {
  resolve(value: unknown): void
  reject(reason: unknown): void
}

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
