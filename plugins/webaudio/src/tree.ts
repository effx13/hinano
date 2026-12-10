import type { Graph, Link } from './tracker'

/** One line of the graph view. */
export interface TreeRow {
  /** Id of the node the row shows. */
  id: number
  /** Nesting level; an input sits one level below the node it feeds. */
  depth: number
  /** The parameter this node modulates, when it feeds one instead of an input. */
  param?: string
  /**
   * Set when the node is already listed: `loop` inside its own inputs (feedback), `seen`
   * elsewhere, because it feeds several nodes. Its inputs are not repeated.
   */
  repeat?: 'loop' | 'seen'
  /** The row is not connected to the destination. */
  loose: boolean
}

interface Step {
  id: number
  depth: number
  param?: string
  leave?: boolean
}

/**
 * Turns a graph into indented rows: the destination first, then the inputs of each node
 * below it, then everything that does not reach the destination.
 *
 * @param graph - Nodes and links of one context.
 * @returns Rows in display order. Every node appears at least once.
 *
 * @example
 * buildRows(tracker.graph(1)).map((row) => '  '.repeat(row.depth) + row.id)
 */
export function buildRows(graph: Graph): TreeRow[] {
  const inputs = new Map<number, Link[]>()
  const feeding = new Set<number>()
  for (const link of graph.links) {
    const list = inputs.get(link.to)
    if (list) list.push(link)
    else inputs.set(link.to, [link])
    feeding.add(link.from)
  }

  const rows: TreeRow[] = []
  const seen = new Set<number>()

  const walk = (root: number, loose: boolean) => {
    const path = new Set<number>()
    const stack: Step[] = [{ id: root, depth: 0 }]
    while (stack.length) {
      const { id, depth, param, leave } = stack.pop()!
      if (leave) {
        path.delete(id)
        continue
      }
      const repeat = path.has(id) ? 'loop' : seen.has(id) ? 'seen' : undefined
      rows.push({ id, depth, param, repeat, loose })
      if (repeat) continue
      seen.add(id)
      path.add(id)
      stack.push({ id, depth, leave: true })
      const children = new Map<string, Link>()
      for (const link of inputs.get(id) ?? []) {
        children.set(`${link.from} ${link.param ?? ''}`, link)
      }
      for (const link of [...children.values()].reverse()) {
        stack.push({ id: link.from, depth: depth + 1, param: link.param })
      }
    }
  }

  const ids = graph.nodes.map((item) => item.id)
  if (ids.includes(0)) walk(0, false)
  for (const id of ids) if (!seen.has(id) && !feeding.has(id)) walk(id, true)
  for (const id of ids) if (!seen.has(id)) walk(id, true)
  return rows
}
