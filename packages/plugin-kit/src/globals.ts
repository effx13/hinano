type AnyRecord = Record<PropertyKey, unknown>

/** Timing options for {@link waitFor} and {@link waitForGlobal}. */
export interface WaitOptions {
  timeout?: number
  interval?: number
  target?: object
}

/** Reads a dotted path such as `__APOLLO_CLIENT__.cache` without throwing. */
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
 * Polls `check` until it returns a truthy value, then resolves with it. Rejects after
 * `timeout` ms (default 10s, `0` waits forever).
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
        return reject(new Error('noah: waitFor timed out'))
      }
      setTimeout(tick, interval)
    }
    tick()
  })
}

/**
 * Waits until a global such as `__TANSTACK_QUERY_CLIENT__` exists on the page.
 *
 * @example
 * const client = await waitForGlobal<QueryClient>('__TANSTACK_QUERY_CLIENT__')
 */
export function waitForGlobal<T = unknown>(path: string, options: WaitOptions = {}): Promise<T> {
  const target = options.target ?? globalThis
  return waitFor(() => readPath(target, path) as T | undefined, options)
}

/**
 * Calls back whenever the page assigns a global, including a value that is already set.
 * Returns a function that restores the original property.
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
 * Replaces a method with a wrapped version and returns a function that restores it, unless
 * someone else patched it since.
 */
export function patchMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  wrap: (original: T[K]) => T[K],
): () => void {
  const original = target[key]
  const patched = wrap(original)
  target[key] = patched
  return () => {
    if (target[key] === patched) target[key] = original
  }
}

/** Wraps a factory so it runs on the first call and returns the same value afterwards. */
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
