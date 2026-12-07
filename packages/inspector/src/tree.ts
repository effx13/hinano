import type { InspectorAdapter } from './adapter'

export interface TreeRow<N extends object = object> {
  node: N
  id: unknown
  depth: number
  expandable: boolean
  expanded: boolean
}

const MAX_ROWS = 5000
const AUTO_DEPTH = 3

export function identityOf<N extends object>(adapter: InspectorAdapter<N>, node: N): unknown {
  return adapter.identity ? adapter.identity(node) : node
}

/**
 * Flattens the component tree into visible rows. Nodes are open down to depth 3 unless the
 * user toggled them, which `toggled` records per identity. With a query, matching nodes
 * are listed flat, wherever they are.
 */
export function flattenTree<N extends object>(
  adapter: InspectorAdapter<N>,
  toggled: ReadonlyMap<unknown, boolean>,
  query = '',
): TreeRow<N>[] {
  const rows: TreeRow<N>[] = []
  const needle = query.trim().toLowerCase()
  const seen = new Set<unknown>()

  const walk = (node: N, depth: number) => {
    if (rows.length >= MAX_ROWS) return
    const id = identityOf(adapter, node)
    if (seen.has(id)) return
    seen.add(id)
    const children = safe(() => adapter.children(node), [])
    if (needle) {
      if (adapter.name(node).toLowerCase().includes(needle)) {
        rows.push({ node, id, depth: 0, expandable: false, expanded: false })
      }
      children.forEach((child) => walk(child, depth + 1))
      return
    }
    const expanded = toggled.get(id) ?? depth < AUTO_DEPTH
    rows.push({ node, id, depth, expandable: children.length > 0, expanded })
    if (expanded) children.forEach((child) => walk(child, depth + 1))
  }

  safe(() => adapter.roots(), []).forEach((root) => walk(root, 0))
  return rows
}

/** Identities from a root down to `target`, or `undefined` when it is not in the tree. */
export function pathTo<N extends object>(
  adapter: InspectorAdapter<N>,
  target: unknown,
): unknown[] | undefined {
  const seen = new Set<unknown>()
  const visit = (node: N, path: unknown[]): unknown[] | undefined => {
    const id = identityOf(adapter, node)
    if (seen.has(id)) return undefined
    seen.add(id)
    const next = [...path, id]
    if (id === target) return next
    for (const child of safe(() => adapter.children(node), [])) {
      const found = visit(child, next)
      if (found) return found
    }
    return undefined
  }
  for (const root of safe(() => adapter.roots(), [])) {
    const found = visit(root, [])
    if (found) return found
  }
  return undefined
}

export function safe<T>(read: () => T, fallback: T): T {
  try {
    return read() ?? fallback
  } catch {
    return fallback
  }
}

/** Parses edited text back into the type of the value it replaces. */
export function parseLike(previous: unknown, text: string): unknown {
  if (typeof previous === 'number') {
    const value = Number(text)
    if (text.trim() === '' || Number.isNaN(value)) throw new Error('Not a number')
    return value
  }
  if (typeof previous === 'boolean') return text === 'true'
  return text
}

export function isEditable(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/**
 * The deepest node whose elements contain `element`, for adapters without
 * {@link InspectorAdapter.find}.
 */
export function findByElement<N extends object>(
  adapter: InspectorAdapter<N>,
  element: Element,
): N | undefined {
  const holds = (node: N) =>
    safe(() => adapter.elements?.(node) ?? [], [] as readonly Element[]).some(
      (item) => item === element || item.contains(element),
    )
  let found: N | undefined
  let level = safe(() => adapter.roots(), [] as readonly N[])
  for (let depth = 0; depth < 500; depth++) {
    const next = level.find(holds)
    if (!next) break
    found = next
    level = safe(() => adapter.children(next), [] as readonly N[])
  }
  return found
}
