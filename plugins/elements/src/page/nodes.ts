import type { DOMNode, NodeId, ProtocolEvents } from '@hinano/protocol'

export const MAX_CHILDREN = 150
const MAX_TEXT = 10_000
const MAX_INLINE_TEXT = 200
const FLUSH_DELAY = 100
const SVG_NS = 'http://www.w3.org/2000/svg'
const IGNORED = new Set(['hinano-devtools', 'hinano-overlay'])

type Emit = <E extends keyof ProtocolEvents>(method: E, params: ProtocolEvents[E]) => void

/** Whether a node belongs to hinano itself and stays out of the tree and the picker. */
export function isIgnored(node: Node): boolean {
  return node.nodeType === 1 && IGNORED.has((node as Element).localName)
}

function isBlankText(node: Node): boolean {
  return node.nodeType === 3 && !/\S/.test(node.nodeValue ?? '')
}

/** Child nodes shown in the tree: no whitespace-only text and no hinano hosts. */
export function visibleChildren(node: Node): Node[] {
  const result: Node[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (!isBlankText(child) && !isIgnored(child)) result.push(child)
  }
  return result
}

function cap(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
}

function shadowOf(node: Node): ShadowRoot | null {
  if (node.nodeType !== 1) return null
  const root = (node as Element).shadowRoot
  return root && root.mode === 'open' ? root : null
}

function frameDocument(node: Node): Document | null {
  if (node.nodeType !== 1 || (node as Element).localName !== 'iframe') return null
  try {
    return (node as HTMLIFrameElement).contentDocument
  } catch {
    return null
  }
}

/** The tree parent of a node, crossing shadow roots and same-origin frames. */
export function parentOf(node: Node): Node | null {
  if (node.parentNode) return node.parentNode
  if (node.nodeType === 11 && (node as ShadowRoot).host) return (node as ShadowRoot).host
  if (node.nodeType === 9) {
    try {
      return (node as Document).defaultView?.frameElement ?? null
    } catch {
      return null
    }
  }
  return null
}

function isExtra(node: Node): boolean {
  return node.nodeType === 9 || (node.nodeType === 11 && !!(node as ShadowRoot).host)
}

function sameOrder(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

export interface NodeTracker {
  idOf(node: Node): NodeId
  node(id: NodeId): Node
  getDocument(doc: Document, depth: number): DOMNode
  requestChildren(id: NodeId, depth: number, limit?: number): void
  /** Sends every unseen ancestor of a node to the frontend and returns the node's id. */
  push(node: Node): NodeId
  /** Processes pending mutations right away. */
  flush(): void
  reset(): void
}

interface Pending {
  parents: Set<Node>
  attributes: Map<Element, Set<string>>
  text: Set<Node>
}

/**
 * Gives page nodes stable ids, describes them lazily and turns DOM mutations into protocol
 * events, but only for nodes the frontend has already seen.
 */
export function createNodeTracker(emit: Emit): NodeTracker {
  let nextId = 1
  const ids = new WeakMap<Node, NodeId>()
  const nodes = new Map<NodeId, Node>()
  const known = new Set<NodeId>()
  const listed = new Map<NodeId, NodeId[]>()
  const limits = new Map<NodeId, number>()
  const counts = new Map<NodeId, number>()
  const extras = new Map<NodeId, NodeId[]>()
  let observed = new WeakSet<Node>()
  let pending: Pending = { parents: new Set(), attributes: new Map(), text: new Set() }
  let timer: ReturnType<typeof setTimeout> | undefined
  let observer: MutationObserver | undefined

  const idOf = (node: Node): NodeId => {
    let id = ids.get(node)
    if (id === undefined) ids.set(node, (id = nextId++))
    nodes.set(id, node)
    return id
  }

  const isKnown = (node: Node) => {
    const id = ids.get(node)
    return id !== undefined && known.has(id)
  }

  const forget = (id: NodeId) => {
    if (!known.delete(id)) return
    listed.get(id)?.forEach(forget)
    extras.get(id)?.forEach(forget)
    listed.delete(id)
    extras.delete(id)
    limits.delete(id)
    counts.delete(id)
    nodes.delete(id)
  }

  // Handlers

  const onRecords = (records: MutationRecord[]) => {
    for (const record of records) {
      const target = record.target
      if (record.type === 'childList') {
        if (isKnown(target)) pending.parents.add(target)
      } else if (record.type === 'attributes') {
        if (!isKnown(target) || !record.attributeName) continue
        const names = pending.attributes.get(target as Element) ?? new Set<string>()
        names.add(record.attributeName)
        pending.attributes.set(target as Element, names)
      } else if (record.type === 'characterData') {
        if (isKnown(target)) pending.text.add(target)
        const parent = target.parentNode
        if (parent && isKnown(parent)) pending.parents.add(parent)
      }
    }
    if (!timer && (pending.parents.size || pending.attributes.size || pending.text.size)) {
      timer = setTimeout(process, FLUSH_DELAY)
    }
  }

  const observe = (root: Node) => {
    if (observed.has(root)) return
    const win = (root.ownerDocument ?? (root as Document)).defaultView ?? globalThis
    if (!observer) {
      if (typeof win.MutationObserver !== 'function') return
      observer = new win.MutationObserver(onRecords)
    }
    observed.add(root)
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
  }

  // Describing

  const describe = (node: Node, depth: number): DOMNode => {
    const id = idOf(node)
    known.add(id)

    const payload: DOMNode = {
      nodeId: id,
      nodeType: node.nodeType,
      nodeName: node.nodeName,
      localName: node.nodeType === 1 ? (node as Element).localName : '',
      nodeValue: cap(node.nodeValue ?? ''),
    }
    const parent = parentOf(node)
    const parentId = parent ? ids.get(parent) : undefined
    if (parentId !== undefined) payload.parentId = parentId

    if (node.nodeType === 1) {
      const element = node as Element
      payload.attributes = []
      for (const attribute of Array.from(element.attributes)) {
        payload.attributes.push(attribute.name, cap(attribute.value))
      }
      if (element.namespaceURI === SVG_NS) payload.isSVG = true

      const shadow = shadowOf(node)
      const frame = frameDocument(node)
      const extra: NodeId[] = []
      if (shadow) {
        observe(shadow)
        const described = describe(shadow, Math.max(depth - 1, 0))
        described.shadowRootType = 'open'
        payload.shadowRoots = [described]
        extra.push(described.nodeId)
      }
      if (frame) {
        observe(frame)
        payload.contentDocument = describe(frame, Math.max(depth - 1, 0))
        extra.push(payload.contentDocument.nodeId)
      }
      if (extra.length) extras.set(id, extra)
    }
    if (node.nodeType === 9) payload.documentURL = (node as Document).URL
    if (node.nodeType === 10) payload.nodeValue = ''

    const children = visibleChildren(node)
    payload.childNodeCount = children.length
    counts.set(id, children.length)

    const inline =
      children.length === 1 &&
      children[0]!.nodeType === 3 &&
      (children[0]!.nodeValue ?? '').length <= MAX_INLINE_TEXT
    if (depth > 0 || inline) payload.children = list(node, depth - 1)
    return payload
  }

  const list = (node: Node, depth: number, limit?: number): DOMNode[] => {
    const id = idOf(node)
    const all = visibleChildren(node)
    const max = Math.max(limit ?? 0, limits.get(id) ?? MAX_CHILDREN)
    const described = all.slice(0, max).map((child) => describe(child, depth))
    listed.set(
      id,
      described.map((child) => child.nodeId),
    )
    limits.set(id, max)
    counts.set(id, all.length)
    return described
  }

  const setChildren = (node: Node, depth: number, limit?: number) => {
    const id = idOf(node)
    listed.get(id)?.forEach(forget)
    emit('DOM.setChildNodes', { parentId: id, nodes: list(node, depth, limit) })
  }

  // Mutations

  const process = () => {
    clearTimeout(timer)
    timer = undefined
    const { parents, attributes, text } = pending
    pending = { parents: new Set(), attributes: new Map(), text: new Set() }

    const diffs: Array<{ id: NodeId; parent: Node; next: Node[]; reorder: boolean }> = []
    for (const parent of parents) {
      const id = ids.get(parent)
      if (id === undefined || !known.has(id)) continue
      const all = visibleChildren(parent)
      const old = listed.get(id)

      if (!old) {
        if (counts.get(id) !== all.length) {
          counts.set(id, all.length)
          emit('DOM.childNodeCountUpdated', { nodeId: id, childNodeCount: all.length })
        }
        continue
      }

      const next = all.slice(0, limits.get(id) ?? MAX_CHILDREN)
      const nextIds = new Set(next.map(idOf))
      const oldIds = new Set(old)
      const keptOld = old.filter((child) => nextIds.has(child))
      const keptNew = next.map(idOf).filter((child) => oldIds.has(child))
      const reorder = !sameOrder(keptOld, keptNew)

      for (const child of old) {
        if (reorder || nextIds.has(child)) continue
        forget(child)
        emit('DOM.childNodeRemoved', { parentNodeId: id, nodeId: child })
      }
      diffs.push({ id, parent, next, reorder })
    }

    // Insertions run after every removal, so a node moved between parents stays known.
    diffs.sort((a, b) => Number(b.reorder) - Number(a.reorder))
    for (const { id, parent, next, reorder } of diffs) {
      const all = visibleChildren(parent)
      if (reorder) {
        setChildren(parent, 0)
      } else {
        const old = new Set(listed.get(id))
        let previous = 0
        for (const child of next) {
          const childId = idOf(child)
          if (!old.has(childId) || !known.has(childId)) {
            emit('DOM.childNodeInserted', {
              parentNodeId: id,
              previousNodeId: previous,
              node: describe(child, 0),
            })
          }
          previous = childId
        }
        listed.set(id, next.map(idOf))
      }
      if (counts.get(id) !== all.length) {
        counts.set(id, all.length)
        emit('DOM.childNodeCountUpdated', { nodeId: id, childNodeCount: all.length })
      }
    }

    for (const [element, names] of attributes) {
      const id = ids.get(element)
      if (id === undefined || !known.has(id)) continue
      for (const name of names) {
        const value = element.getAttribute(name)
        if (value === null) emit('DOM.attributeRemoved', { nodeId: id, name })
        else emit('DOM.attributeModified', { nodeId: id, name, value: cap(value) })
      }
    }

    for (const node of text) {
      const id = ids.get(node)
      if (id === undefined || !known.has(id)) continue
      emit('DOM.characterDataModified', { nodeId: id, characterData: cap(node.nodeValue ?? '') })
    }
  }

  // Public API

  const node = (id: NodeId): Node => {
    const found = nodes.get(id)
    if (!found) throw new Error('Could not find node with given id')
    return found
  }

  const push = (target: Node): NodeId => {
    flush()
    const chain: Node[] = []
    for (let current: Node | null = target; current; current = parentOf(current)) {
      chain.unshift(current)
    }
    // A frontend that never asked for the tree, such as a component inspector, starts it here.
    if (chain[0]?.nodeType === 9 && !known.size) {
      observe(chain[0])
      describe(chain[0], 0)
    }
    if (chain[0]?.nodeType !== 9 || !isKnown(chain[0])) {
      throw new Error('Node is not part of the inspected document')
    }
    if (isIgnored(target) || isBlankText(target)) throw new Error('Node is not shown in the tree')

    for (let index = 1; index < chain.length; index++) {
      const parent = chain[index - 1]!
      const child = chain[index]!
      if (isKnown(child)) continue
      if (isExtra(child)) {
        const grandparent = chain[index - 2]
        if (grandparent) setChildren(grandparent, 0)
        continue
      }
      const position = visibleChildren(parent).indexOf(child)
      if (position < 0) throw new Error('Node is not shown in the tree')
      setChildren(parent, 0, position + 1)
    }
    return idOf(target)
  }

  const flush = () => {
    if (observer) onRecords(observer.takeRecords())
    process()
  }

  const reset = () => {
    clearTimeout(timer)
    timer = undefined
    observer?.disconnect()
    observer = undefined
    observed = new WeakSet()
    pending = { parents: new Set(), attributes: new Map(), text: new Set() }
    known.clear()
    listed.clear()
    limits.clear()
    counts.clear()
    extras.clear()
    nodes.clear()
  }

  return {
    idOf,
    node,
    push,
    flush,
    reset,
    getDocument(doc, depth) {
      reset()
      observe(doc)
      return describe(doc, depth)
    },
    requestChildren(id, depth, limit) {
      flush()
      setChildren(node(id), depth, limit)
    },
  }
}
