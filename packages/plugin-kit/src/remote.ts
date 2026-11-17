import type { CallArgument, RemoteObject, Session } from '@noah/protocol'

/** Thrown when page-side code fails. `remote` holds the error as a remote object. */
export class RemoteError extends Error {
  readonly remote: RemoteObject

  constructor(remote: RemoteObject, text: string) {
    super(remote.description ?? text)
    this.remote = remote
  }
}

function toArgument(value: unknown): CallArgument {
  if (typeof value === 'number' && !Number.isFinite(value))
    return { unserializableValue: String(value) }
  if (typeof value === 'bigint') return { unserializableValue: `${value}n` }
  return { value }
}

/**
 * Evaluates an expression in the page and returns the result as plain JSON. Awaits
 * promises.
 */
export async function evaluateValue<T = unknown>(session: Session, expression: string): Promise<T> {
  const response = await session.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    silent: true,
  })
  if (response.exceptionDetails)
    throw new RemoteError(response.result, response.exceptionDetails.text)
  return response.result.value as T
}

/**
 * Runs a function in the page with JSON arguments and returns its JSON result. The function
 * is sent as source text, so it must not use variables from the enclosing scope.
 *
 * @example
 * const title = await callInPage(session, () => document.title)
 */
export async function callInPage<A extends unknown[], R>(
  session: Session,
  fn: (...args: A) => R | Promise<R>,
  ...args: A
): Promise<Awaited<R>> {
  const response = await session.send('Runtime.callFunctionOn', {
    functionDeclaration: fn.toString(),
    arguments: args.map(toArgument),
    returnByValue: true,
    awaitPromise: true,
    silent: true,
  })
  if (response.exceptionDetails)
    throw new RemoteError(response.result, response.exceptionDetails.text)
  return response.result.value as Awaited<R>
}

/** Listens to several protocol events with one listener and returns a single unsubscribe. */
export function subscribe<E extends Parameters<Session['on']>[0]>(
  session: Session,
  events: E[],
  listener: Parameters<Session['on']>[1],
): () => void {
  const offs = events.map((event) => session.on(event, listener as never))
  return () => offs.forEach((off) => off())
}
