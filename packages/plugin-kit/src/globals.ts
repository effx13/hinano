import { disguise } from '@hinano/plugin-kit/agent'

type AnyRecord = Record<PropertyKey, unknown>

/** Timing options for {@link waitFor} and {@link waitForGlobal}. */
export interface WaitOptions {
  /**
   * Milliseconds to wait before rejecting. `0` waits forever.
   *
   * @default 10000
   */
  timeout?: number
  /**
   * Milliseconds between checks.
   *
   * @default 100
   */
  interval?: number
  /**
   * Object the path is read from. Only used by {@link waitForGlobal}; pass an iframe's
   * `contentWindow` to wait for a global in another window.
   *
   * @default globalThis
   */
  target?: object
}

/**
 * Reads a dotted path such as `__APOLLO_CLIENT__.cache` without throwing. Getters that throw
 * and missing or primitive intermediate values all yield `undefined`.
 *
 * @param target - Object to start from, usually `window`.
 * @param path - Property names separated by dots. Keys that contain dots cannot be addressed.
 * @returns The value at the end of the path, or `undefined`.
 *
 * @example
 * const cache = readPath(window, '__APOLLO_CLIENT__.cache')
 */
export function readPath(target: object, path: string): unknown {
  let current: unknown = target
  for (const key of path.split('.')) {
    if ((typeof current !== 'object' && typeof current !== 'function') || current === null)
      return undefined
    try {
      current = (current as AnyRecord)[key]
    } catch {
      return undefined
    }
  }
  return current
}

/**
 * Polls `check` until it returns a truthy value, then resolves with it. The first check runs
 * synchronously. Exceptions thrown by `check` count as "not yet".
 *
 * @param check - Returns the value once it is available, or a falsy value to keep waiting.
 * @param options - Polling interval and timeout.
 * @returns The first truthy value returned by `check`. Rejects with an `Error` after
 * `timeout` ms.
 *
 * @remarks
 * Polling cannot be cancelled other than by the timeout. Prefer {@link onGlobalAssigned} when
 * you need to react to a global without polling, or to stop waiting on cleanup.
 *
 * @example
 * const store = await waitFor(() => document.querySelector('#app')?.__store)
 */
export function waitFor<T>(
  check: () => T | undefined | null | false,
  options: Omit<WaitOptions, 'target'> = {},
): Promise<T> {
  const { timeout = 10_000, interval = 100 } = options
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      let value: T | undefined | null | false
      try {
        value = check()
      } catch {
        value = undefined
      }
      if (value) return resolve(value)
      if (timeout > 0 && Date.now() - started >= timeout) {
        return reject(new Error('hinano: waitFor timed out'))
      }
      setTimeout(tick, interval)
    }
    tick()
  })
}

/**
 * Waits until a global such as `__TANSTACK_QUERY_CLIENT__` exists on the page, by polling
 * {@link readPath}.
 *
 * @param path - Dotted path read from `options.target`.
 * @param options - Polling interval, timeout and the object to read from.
 * @returns The value once it is truthy. Rejects after the timeout, 10 seconds by default.
 *
 * @example
 * const client = await waitForGlobal<QueryClient>('__TANSTACK_QUERY_CLIENT__', { timeout: 0 })
 *
 * @see {@link onGlobalAssigned} to be notified on every assignment instead of polling.
 */
export function waitForGlobal<T = unknown>(path: string, options: WaitOptions = {}): Promise<T> {
  const target = options.target ?? globalThis
  return waitFor(() => readPath(target, path) as T | undefined, options)
}

/**
 * Calls back whenever the page assigns a global, including a value that is already set.
 *
 * It replaces the property with an accessor that forwards to the original value or accessor
 * and reports every assignment, so the page keeps working and nothing is polled. Use it to
 * pick up objects that libraries or apps expose for devtools, such as
 * `window.__TANSTACK_QUERY_CLIENT__ = queryClient`.
 *
 * @param name - Own property name on `target`. Not a dotted path.
 * @param callback - Called synchronously with each non-`undefined` value: once immediately
 * if the property already holds one, then on every later assignment, even of the same value.
 * @param target - Object that owns the property.
 * @returns A function that stops the notifications and restores a plain data property (or
 * the original descriptor) that keeps the latest value.
 *
 * @remarks
 * Non-configurable properties cannot be watched: the callback is called once with the
 * current value, if any, and the returned function does nothing. Watching the same name
 * twice works, but restore in reverse order.
 *
 * @example
 * setup(context) {
 *   return onGlobalAssigned<QueryClient>('__TANSTACK_QUERY_CLIENT__', (client) => {
 *     clients.add(client)
 *   })
 * }
 */
export function onGlobalAssigned<T = unknown>(
  name: string,
  callback: (value: T) => void,
  target: object = globalThis,
): () => void {
  const host = target as AnyRecord
  const existing = Object.getOwnPropertyDescriptor(host, name)
  if (existing && !existing.configurable) {
    if (host[name] !== undefined) callback(host[name] as T)
    return () => undefined
  }
  if (existing && 'value' in existing && existing.value !== undefined) {
    callback(existing.value as T)
  }
  let value = existing && 'value' in existing ? (existing.value as T) : undefined
  let active = true
  Object.defineProperty(host, name, {
    configurable: true,
    enumerable: existing?.enumerable ?? true,
    get: () => (existing?.get ? existing.get.call(host) : value),
    set(next: T) {
      if (existing?.set) existing.set.call(host, next)
      value = next
      if (active && next !== undefined) callback(next)
    },
  })
  return () => {
    active = false
    const current = host[name]
    if (existing) Object.defineProperty(host, name, existing)
    else delete host[name]
    if (!existing?.get && current !== undefined) host[name] = current
  }
}

/**
 * Replaces a method with a wrapped version, typically to observe calls to a page API such as
 * `history.pushState` or `console.log`.
 *
 * @param target - Object that owns the method.
 * @param key - Method name.
 * @param wrap - Receives the original method and returns the replacement. Call the original
 * with `original.apply(this, args)` to keep the behavior.
 * @returns A function that restores the original, unless someone else patched the method
 * since, in which case it leaves their patch in place instead of breaking it.
 *
 * @example
 * const restore = patchMethod(history, 'pushState', (original) =>
 *   function (this: History, ...args) {
 *     onNavigate(args[2])
 *     return original.apply(this, args)
 *   },
 * )
 */
export function patchMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  wrap: (original: T[K]) => T[K],
): () => void {
  const original = target[key]
  const patched = wrap(original)
  if (typeof patched === 'function') disguise(patched as never, original)
  target[key] = patched
  return () => {
    if (target[key] === patched) target[key] = original
  }
}

/**
 * Wraps a factory so it runs on the first call and returns the same value afterwards. Use it
 * to create expensive objects, such as a store or a page-side helper, only when first
 * needed.
 *
 * @param factory - Creates the value. If it throws, nothing is cached and the next call
 * tries again.
 * @returns A function that returns the cached value.
 *
 * @example
 * const getModel = definedOnce(() => createDomModel(context.session))
 */
export function definedOnce<T>(factory: () => T): () => T {
  let created = false
  let value: T
  return () => {
    if (!created) {
      value = factory()
      created = true
    }
    return value
  }
}
