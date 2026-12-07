export interface Change {
  path: string
  kind: 'added' | 'removed' | 'changed'
  before?: unknown
  after?: unknown
}

const MAX_CHANGES = 200
const MAX_DEPTH = 12
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/

function isTraversable(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return Array.isArray(value) || proto === Object.prototype || proto === null
}

function join(path: string, key: string, array: boolean): string {
  if (array) return `${path}[${key}]`
  if (IDENTIFIER.test(key)) return path ? `${path}.${key}` : key
  return `${path}[${JSON.stringify(key)}]`
}

/**
 * Lists what changed between two states, down to the deepest plain object or array that
 * differs. Objects are compared by reference first, so unchanged branches of immutable
 * state are skipped without being walked.
 *
 * @param before - Earlier state.
 * @param after - Later state.
 * @returns At most 200 changes, in key order.
 */
export function diff(before: unknown, after: unknown): Change[] {
  const changes: Change[] = []

  const walk = (a: unknown, b: unknown, path: string, depth: number) => {
    if (Object.is(a, b) || changes.length >= MAX_CHANGES) return
    if (
      depth < MAX_DEPTH &&
      isTraversable(a) &&
      isTraversable(b) &&
      Array.isArray(a) === Array.isArray(b)
    ) {
      const array = Array.isArray(a)
      const keys = new Set([...Object.keys(a), ...Object.keys(b)])
      for (const key of keys) {
        const next = join(path, key, array)
        if (!(key in b)) changes.push({ path: next, kind: 'removed', before: a[key] })
        else if (!(key in a)) changes.push({ path: next, kind: 'added', after: b[key] })
        else walk(a[key], b[key], next, depth + 1)
        if (changes.length >= MAX_CHANGES) return
      }
      return
    }
    changes.push({ path: path || '(root)', kind: 'changed', before: a, after: b })
  }

  walk(before, after, '', 0)
  return changes
}

/**
 * Short one-line text for a value, for diff rows and lists.
 *
 * @param value - Any value.
 * @param max - Longest result before it is cut with an ellipsis.
 */
export function preview(value: unknown, max = 80): string {
  let text: string
  if (value === undefined) text = 'undefined'
  else if (typeof value === 'function') text = 'ƒ()'
  else if (typeof value === 'bigint') text = `${value}n`
  else {
    try {
      text = JSON.stringify(value) ?? String(value)
    } catch {
      text = Object.prototype.toString.call(value)
    }
  }
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
