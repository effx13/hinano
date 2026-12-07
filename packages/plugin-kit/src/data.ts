/**
 * Formats a byte count for display, such as `12.3 kB`, using decimal units (1 kB = 1000 B)
 * like browser devtools do.
 *
 * @param bytes - Byte count. Negative values keep their sign.
 * @param digits - Decimal places for kB and above. Plain bytes are never rounded.
 * @returns The formatted size, or `–` for `NaN` and infinite values.
 *
 * @example
 * formatBytes(512) // '512 B'
 * formatBytes(1_234_567) // '1.2 MB'
 */
export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes)) return '–'
  const units = ['B', 'kB', 'MB', 'GB']
  let value = Math.abs(bytes)
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit++
  }
  const sign = bytes < 0 ? '-' : ''
  return `${sign}${unit === 0 ? value : value.toFixed(digits)} ${units[unit]}`
}

/**
 * Formats a duration for display, picking the unit by size: `µs` below 1 ms, whole `ms`
 * below a second, `s` with two decimals below a minute, then `min` and `s`.
 *
 * @param ms - Duration in milliseconds.
 * @returns The formatted duration, or `–` for `NaN` and infinite values.
 *
 * @example
 * formatDuration(0.42) // '420 µs'
 * formatDuration(1250) // '1.25 s'
 * formatDuration(125_000) // '2 min 5 s'
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return '–'
  if (ms < 1) return `${Math.round(ms * 1000)} µs`
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`
  const minutes = Math.floor(ms / 60_000)
  return `${minutes} min ${Math.round((ms % 60_000) / 1000)} s`
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0')
}

/**
 * Formats a timestamp as local wall-clock time with milliseconds, such as `14:03:22.418`,
 * for log and request timelines.
 *
 * @param timestamp - Epoch milliseconds, as from `Date.now()`. Not a `performance.now()` value.
 */
export function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

/**
 * Shortens text to at most `max` characters, replacing the end with a single `…` character
 * when it is cut.
 *
 * @param text - Text to shorten.
 * @param max - Maximum length of the result, including the ellipsis.
 */
export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text
}

/** Limits for {@link toPlain} and {@link safeStringify}. */
export interface ToPlainOptions {
  /**
   * Nesting depth after which objects are replaced by `{…}` and arrays by `Array(n)`.
   *
   * @default 6
   */
  depth?: number
  /**
   * Maximum number of keys per object, items per array, and entries per Map or Set. The rest
   * are dropped silently.
   *
   * @default 200
   */
  maxKeys?: number
  /**
   * Maximum string length. Longer strings are cut and end with `…`.
   *
   * @default 10000
   */
  maxString?: number
}

const CIRCULAR = '[Circular]'

/**
 * Turns any page value into JSON-safe data that can be displayed, stored or sent over the
 * protocol, without throwing.
 *
 * Conversions:
 * - Dates become ISO strings, RegExps their source text, and errors `{ name, message, stack }`.
 * - Maps become arrays of `[key, value]` pairs and Sets arrays of values.
 * - DOM nodes become `<tagname>`, functions `ƒ name()`, and bigints `123n`.
 * - `NaN` and infinities become strings, and `undefined` stays `undefined`.
 * - Repeated references within one path become `[Circular]`, and getters that throw become
 *   `[Thrown]`.
 * - Only own enumerable string keys of plain objects and class instances are kept.
 *
 * @param value - Any value.
 * @param options - Depth, key and string limits.
 * @returns A structure of plain objects, arrays and primitives.
 *
 * @example
 * context.storage.set('lastState', toPlain(store.getState(), { depth: 4 }))
 */
export function toPlain(value: unknown, options: ToPlainOptions = {}): unknown {
  const { depth = 6, maxKeys = 200, maxString = 10_000 } = options
  const seen = new WeakSet<object>()
  const visit = (input: unknown, level: number): unknown => {
    switch (typeof input) {
      case 'string':
        return input.length > maxString ? `${input.slice(0, maxString)}…` : input
      case 'number':
        return Number.isFinite(input) ? input : String(input)
      case 'bigint':
        return `${input}n`
      case 'symbol':
        return String(input)
      case 'function':
        return `ƒ ${(input as Function).name || 'anonymous'}()`
      case 'undefined':
        return undefined
      case 'boolean':
        return input
    }
    if (input === null) return null
    const object = input as object
    if (seen.has(object)) return CIRCULAR
    if (level >= depth) return Array.isArray(object) ? `Array(${object.length})` : '{…}'
    seen.add(object)
    try {
      if (object instanceof Date) return object.toISOString()
      if (object instanceof RegExp) return String(object)
      if (object instanceof Error)
        return { name: object.name, message: object.message, stack: object.stack }
      if (object instanceof Map) {
        return Array.from(object.entries())
          .slice(0, maxKeys)
          .map(([key, item]) => [visit(key, level + 1), visit(item, level + 1)])
      }
      if (object instanceof Set) {
        return Array.from(object.values())
          .slice(0, maxKeys)
          .map((item) => visit(item, level + 1))
      }
      if (Array.isArray(object))
        return object.slice(0, maxKeys).map((item) => visit(item, level + 1))
      if (typeof Node === 'function' && object instanceof Node)
        return `<${object.nodeName.toLowerCase()}>`
      const result: Record<string, unknown> = {}
      for (const key of Object.keys(object).slice(0, maxKeys)) {
        try {
          result[key] = visit((object as Record<string, unknown>)[key], level + 1)
        } catch {
          result[key] = '[Thrown]'
        }
      }
      return result
    } finally {
      seen.delete(object)
    }
  }
  return visit(value, 0)
}

/**
 * `JSON.stringify` that never throws, built on {@link toPlain}. Use it to copy or download
 * page values that may contain cycles, DOM nodes or bigints.
 *
 * @param value - Any value.
 * @param space - Indentation, as for `JSON.stringify`.
 * @param options - Limits passed to {@link toPlain}.
 * @returns JSON text, `undefined` for a top-level `undefined`, or `String(value)` as a last
 * resort.
 *
 * @example
 * await copyText(safeStringify(entry, 2))
 */
export function safeStringify(value: unknown, space?: number, options?: ToPlainOptions): string {
  try {
    return JSON.stringify(toPlain(value, options), null, space) ?? 'undefined'
  } catch {
    return String(value)
  }
}

/**
 * Creates a fixed-size buffer that keeps the last `capacity` items, for logs and event
 * histories that must not grow without bound.
 *
 * The returned object has `push(item)`, which returns the oldest item when it was evicted so
 * you can release its resources, `toArray()` for a copy oldest-first, `clear()` and a
 * `size` getter.
 *
 * @param capacity - Maximum number of items kept.
 *
 * @example
 * const entries = createRingBuffer<LogEntry>(1000)
 * const dropped = entries.push(entry)
 * if (dropped) release(dropped)
 */
export function createRingBuffer<T>(capacity: number) {
  const items: T[] = []
  return {
    push(item: T): T | undefined {
      items.push(item)
      return items.length > capacity ? items.shift() : undefined
    },
    toArray: () => items.slice(),
    clear: () => {
      items.length = 0
    },
    get size() {
      return items.length
    },
  }
}

/**
 * Returns a short id that is unique enough for UI keys and DOM ids, built from the current
 * time and random characters. Not cryptographically secure.
 *
 * @param prefix - Text put in front of the id, such as `row-`.
 */
export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}
