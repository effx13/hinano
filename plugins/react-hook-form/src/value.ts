const MAX_KEYS = 200

/** Whether a value is a plain object or an array. */
export function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  return Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype
}

function describe(value: unknown): unknown {
  if (value instanceof Date) return String(value)
  if (typeof File === 'function' && value instanceof File) return `File ${value.name}`
  if (typeof FileList === 'function' && value instanceof FileList) {
    return Array.from(value, (file) => file.name).join(', ') || 'No file'
  }
  if (typeof value === 'object' && value !== null) return Object.prototype.toString.call(value)
  return typeof value === 'string' ? value : String(value)
}

/** Copies a form value into plain data that can be shown as a tree or turned into JSON. */
export function toPlain(value: unknown, depth = 6, parents: readonly unknown[] = []): unknown {
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (!isPlain(value)) return describe(value)
  if (parents.includes(value)) return '[Circular]'
  if (parents.length >= depth) return Array.isArray(value) ? `Array(${value.length})` : '{…}'
  const chain = [...parents, value]
  if (Array.isArray(value)) {
    return value.slice(0, MAX_KEYS).map((item) => toPlain(item, depth, chain))
  }
  const copy: Record<string, unknown> = {}
  for (const key of Object.keys(value).slice(0, MAX_KEYS)) {
    copy[key] = toPlain(value[key], depth, chain)
  }
  return copy
}

/** Formats a value for a single line. */
export function preview(value: unknown, max = 120): string {
  const json = isPlain(value) || typeof value === 'string'
  const text = json
    ? JSON.stringify(typeof value === 'string' ? value.slice(0, max) : toPlain(value, 4))
    : String(describe(value))
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Structural equality of form values. Anything but plain data and dates compares by identity. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime()
  if (!isPlain(a) || !isPlain(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && sameValue(a[key], b[key]))
  )
}
