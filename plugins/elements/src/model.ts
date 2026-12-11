import type { DOMNode, NodeId, Session } from '@hinano/protocol'
import { batch, createSignal } from 'solid-js'
import type { Accessor, Setter } from 'solid-js'

const MORE_STEP = 500

export function errorText(reason: unknown): string {
  return String((reason as Error)?.message ?? reason)
}

export interface ModelNode {
  id: NodeId
  parentId?: NodeId
  nodeType: number
  nodeName: string
  localName: string
  shadowRootType?: string
  /** Shadow roots and frame documents, shown before the regular children. */
  extras: NodeId[]
  attributes: Accessor<string[]>
  setAttributes: Setter<string[]>
  value: Accessor<string>
  setValue: Setter<string>
  children: Accessor<NodeId[] | undefined>
  setChildren: Setter<NodeId[] | undefined>
  count: Accessor<number>
  setCount: Setter<number>
  expanded: Accessor<boolean>
  setExpanded: Setter<boolean>
}

export interface DomModel {
  root: Accessor<NodeId | undefined>
  selected: Accessor<NodeId | undefined>
  error: Accessor<string | undefined>
  /** Node to scroll into view in the tree, cleared once the tree has done it. */
  scrollTarget: Accessor<NodeId | undefined>
  setScrollTarget: Setter<NodeId | undefined>
  /** Bumps when the selected node's attributes or children change, so details can refresh. */
  revision: Accessor<number>
  get(id: NodeId | undefined): ModelNode | undefined
  load(): Promise<void>
  ready(): Promise<void>
  expand(id: NodeId, open?: boolean): void
  loadMore(id: NodeId): void
  select(id: NodeId | undefined): void
  reveal(id: NodeId): void
  /** Ancestors of a node from the document down, including the node. */
  path(id: NodeId): ModelNode[]
  setActive(active: boolean): void
  onInspect(listener: (id: NodeId) => void): () => void
  dispose(): void
}

/** Frontend mirror of the page DOM, kept up to date from protocol events. */
export function createDomModel(session: Session): DomModel {
  const nodes = new Map<NodeId, ModelNode>()
  const inspectListeners = new Set<(id: NodeId) => void>()
  const [root, setRoot] = createSignal<NodeId>()
  const [selected, setSelected] = createSignal<NodeId>()
  const [error, setError] = createSignal<string>()
  const [scrollTarget, setScrollTarget] = createSignal<NodeId>()
  const [revision, setRevision] = createSignal(0)
  let loading: Promise<void> | undefined
  let active = false

  const touch = (id: NodeId) => {
    if (id === selected()) setRevision((value) => value + 1)
  }

  const add = (payload: DOMNode): ModelNode => {
    const [attributes, setAttributes] = createSignal(payload.attributes ?? [])
    const [value, setValue] = createSignal(payload.nodeValue)
    const [children, setChildren] = createSignal<NodeId[] | undefined>()
    const [count, setCount] = createSignal(payload.childNodeCount ?? 0)
    const [expanded, setExpanded] = createSignal(false)

    const node: ModelNode = {
      id: payload.nodeId,
      parentId: payload.parentId,
      nodeType: payload.nodeType,
      nodeName: payload.nodeName,
      localName: payload.localName,
      shadowRootType: payload.shadowRootType,
      extras: [],
      attributes,
      setAttributes,
      value,
      setValue,
      children,
      setChildren,
      count,
      setCount,
      expanded,
      setExpanded,
    }
    nodes.set(node.id, node)

    for (const extra of [...(payload.shadowRoots ?? []), payload.contentDocument]) {
      if (!extra) continue
      add({ ...extra, parentId: node.id })
      node.extras.push(extra.nodeId)
    }
    if (payload.children) setChildren(payload.children.map((child) => add(child).id))
    return node
  }

  const drop = (id: NodeId) => {
    const node = nodes.get(id)
    if (!node) return
    nodes.delete(id)
    node.extras.forEach(drop)
    node.children()?.forEach(drop)
  }

  const get = (id: NodeId | undefined) => (id === undefined ? undefined : nodes.get(id))

  const path = (id: NodeId): ModelNode[] => {
    const result: ModelNode[] = []
    for (let node = nodes.get(id); node; node = get(node.parentId)) result.unshift(node)
    return result
  }

  const highlight = () => {
    const id = selected()
    if (!active || id === undefined) return
    session.send('Overlay.highlightNode', { nodeId: id }).catch(() => {})
  }

  // Protocol events

  const offs = [
    session.on('DOM.setChildNodes', ({ parentId, nodes: payloads }) => {
      const parent = nodes.get(parentId)
      if (!parent) return
      batch(() => {
        parent.children()?.forEach(drop)
        parent.setChildren(payloads.map((payload) => add(payload).id))
      })
      touch(parentId)
    }),
    session.on('DOM.childNodeInserted', ({ parentNodeId, previousNodeId, node }) => {
      const parent = nodes.get(parentNodeId)
      const list = parent?.children()
      if (!parent || !list) return
      const added = add(node)
      const index = previousNodeId ? list.indexOf(previousNodeId) + 1 : 0
      parent.setChildren([...list.slice(0, index), added.id, ...list.slice(index)])
      touch(parentNodeId)
    }),
    session.on('DOM.childNodeRemoved', ({ parentNodeId, nodeId }) => {
      const parent = nodes.get(parentNodeId)
      parent?.setChildren((list) => list?.filter((id) => id !== nodeId))
      const current = selected()
      if (current !== undefined && path(current).some((node) => node.id === nodeId)) {
        select(parentNodeId)
      }
      drop(nodeId)
      touch(parentNodeId)
    }),
    session.on('DOM.childNodeCountUpdated', ({ nodeId, childNodeCount }) => {
      nodes.get(nodeId)?.setCount(childNodeCount)
    }),
    session.on('DOM.attributeModified', ({ nodeId, name, value }) => {
      nodes.get(nodeId)?.setAttributes((list) => {
        const next = list.slice()
        const index = next.findIndex((item, position) => position % 2 === 0 && item === name)
        if (index >= 0) next[index + 1] = value
        else next.push(name, value)
        return next
      })
      touch(nodeId)
    }),
    session.on('DOM.attributeRemoved', ({ nodeId, name }) => {
      nodes.get(nodeId)?.setAttributes((list) => {
        const index = list.findIndex((item, position) => position % 2 === 0 && item === name)
        return index < 0 ? list : [...list.slice(0, index), ...list.slice(index + 2)]
      })
      touch(nodeId)
    }),
    session.on('DOM.characterDataModified', ({ nodeId, characterData }) => {
      nodes.get(nodeId)?.setValue(characterData)
      touch(nodeId)
    }),
    session.on('Overlay.inspectNodeRequested', ({ nodeId }) => {
      reveal(nodeId)
      inspectListeners.forEach((listener) => listener(nodeId))
    }),
  ]

  // Actions

  const expand = (id: NodeId, open = true) => {
    const node = nodes.get(id)
    if (!node) return
    node.setExpanded(open)
    if (open && !node.children() && node.count() > 0) {
      session.send('DOM.requestChildNodes', { nodeId: id }).catch(() => {})
    }
  }

  const select = (id: NodeId | undefined) => {
    setSelected(id)
    if (id === undefined) {
      session.send('Overlay.hideHighlight', {}).catch(() => {})
      return
    }
    highlight()
    session.send('DOM.setInspectedNode', { nodeId: id }).catch(() => {})
  }

  const reveal = (id: NodeId) => {
    const ancestors = path(id)
    batch(() => {
      ancestors.slice(0, -1).forEach((node) => expand(node.id))
      select(id)
      setScrollTarget(id)
    })
  }

  const load = (): Promise<void> => {
    loading = (async () => {
      try {
        setError(undefined)
        await Promise.all([
          session.send('DOM.enable', {}),
          session.send('CSS.enable', {}),
          session.send('Overlay.enable', {}),
        ])
        const { root: document } = await session.send('DOM.getDocument', { depth: 3 })
        batch(() => {
          nodes.clear()
          add(document)
          setRoot(document.nodeId)
          setSelected(undefined)
        })

        const html = get(
          get(document.nodeId)
            ?.children()
            ?.find((id) => get(id)?.nodeType === 1),
        )
        if (html) {
          expand(document.nodeId)
          expand(html.id)
          const body = html
            .children()
            ?.map(get)
            .find((node) => node?.localName === 'body')
          if (body) {
            expand(body.id)
            select(body.id)
          }
        }
      } catch (reason) {
        setError(errorText(reason))
      }
    })()
    return loading
  }

  return {
    root,
    selected,
    error,
    scrollTarget,
    setScrollTarget,
    revision,
    get,
    load,
    ready: () => loading ?? load(),
    expand,
    loadMore(id) {
      const node = nodes.get(id)
      const shown = node?.children()?.length ?? 0
      session
        .send('DOM.requestChildNodes', { nodeId: id, limit: shown + MORE_STEP })
        .catch(() => {})
    },
    select,
    reveal,
    path,
    setActive(value) {
      active = value
      if (value) highlight()
      else {
        session.send('Overlay.setInspectMode', { mode: 'none' }).catch(() => {})
        session.send('Overlay.hideHighlight', {}).catch(() => {})
      }
    },
    onInspect(listener) {
      inspectListeners.add(listener)
      return () => inspectListeners.delete(listener)
    },
    dispose() {
      offs.forEach((off) => off())
      nodes.clear()
      session.send('Overlay.hideHighlight', {}).catch(() => {})
      session.send('DOM.disable', {}).catch(() => {})
    },
  }
}
