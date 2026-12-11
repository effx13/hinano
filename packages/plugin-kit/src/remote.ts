import type { CallArgument, RemoteObject, Session } from '@hinano/plugin-kit/protocol'

/**
 * Thrown by {@link evaluateValue} and {@link callInPage} when the code running in the page
 * throws or rejects. The message is the page error's description, usually including its
 * stack.
 */
export class RemoteError extends Error {
  /** The thrown value as a protocol remote object, for display in an object viewer. */
  readonly remote: RemoteObject

  /**
   * @param remote - The thrown value as a remote object.
   * @param text - Fallback message when the remote object has no description.
   */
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
 * Evaluates an expression in the page's global scope and returns the result as plain JSON.
 * If the expression yields a promise, its resolved value is returned.
 *
 * @param session - `context.session`.
 * @param expression - JavaScript source evaluated like a classic script.
 * @returns The JSON-serialized result. Values JSON cannot represent, such as functions,
 * DOM nodes or `undefined`, come back as `undefined` or an empty object. Rejects with a
 * {@link RemoteError} when the expression throws or the promise rejects.
 *
 * @example
 * const version = await evaluateValue<string>(context.session, 'window.APP_VERSION')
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
 * Runs a function in the page with JSON arguments and returns its JSON result. If it
 * returns a promise, the resolved value is returned.
 *
 * @param session - `context.session`.
 * @param fn - The function to run. It is sent as source text, so it must not use variables or
 * imports from the enclosing scope; pass everything it needs as arguments.
 * @param args - JSON-serializable arguments. `NaN`, infinities and bigints are also supported.
 * @returns The JSON-serialized result. Rejects with a {@link RemoteError} when the function
 * throws or the promise rejects.
 *
 * @remarks
 * Bundlers and minifiers may rewrite the function, for example by inlining helpers, so keep
 * it small and self-contained.
 *
 * @example
 * const count = await callInPage(context.session, (selector) => document.querySelectorAll(selector).length, 'img')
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

/**
 * Listens to several protocol events with one listener, for example every Network event
 * that should trigger a refresh.
 *
 * @param session - `context.session`.
 * @param events - Protocol event names, such as `Network.requestWillBeSent`.
 * @param listener - Called with the params of each event.
 * @returns A single function that removes all the listeners.
 *
 * @remarks
 * Most domains only send events after their `<Domain>.enable` method was called on the
 * session.
 *
 * @example
 * const off = subscribe(
 *   context.session,
 *   ['Network.requestWillBeSent', 'Network.loadingFinished'],
 *   () => scheduleRender(),
 * )
 */
export function subscribe<E extends Parameters<Session['on']>[0]>(
  session: Session,
  events: E[],
  listener: Parameters<Session['on']>[1],
): () => void {
  const offs = events.map((event) => session.on(event, listener as never))
  return () => offs.forEach((off) => off())
}
