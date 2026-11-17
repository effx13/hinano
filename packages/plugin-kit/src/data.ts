/** Formats a byte count for display, such as `12.3 kB`. */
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

/** Formats milliseconds for display, such as `340 ms` or `1.25 s`. */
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

/** Formats a timestamp as wall-clock time with milliseconds, such as `14:03:22.418`. */
export function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

/** Shortens text to `max` characters, ending with an ellipsis. */
export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text
}

/** Limits for {@link toPlain}. */
export interface ToPlainOptions {
  depth?: number
  maxKeys?: number
  maxString?: number
}

const CIRCULAR = '[Circular]'

/**
 * Turns any page value into JSON-safe data. Handles cycles, Maps, Sets, Dates, errors, DOM
 * nodes and functions, and stops at the given depth.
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

/** `JSON.stringify` that never throws, built on {@link toPlain}. */
export function safeStringify(value: unknown, space?: number, options?: ToPlainOptions): string {
  try {
    return JSON.stringify(toPlain(value, options), null, space) ?? 'undefined'
  } catch {
    return String(value)
  }
}

/** Keeps the last `capacity` items. `push` returns the item that was dropped, if any. */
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

/** Returns a short unique id, optionally prefixed. */
export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}
