import { defineDomain, serialize } from '@hinano/agent'
import { parseAttributes, setAttribute } from './page/attributes'
import { computedStyle, matchedRules, parseDeclarations } from './page/css'
import { createNodeTracker, isIgnored } from './page/nodes'
import { boxModel, createOverlay } from './page/overlay'
import type { Overlay } from './page/overlay'

const OBJECT_GROUP = 'elements'
const MAX_SEARCH_RESULTS = 1000
const INSPECTED = '$0'

function asElement(node: Node): Element {
  if (node.nodeType !== 1) throw new Error('Node is not an element')
  return node as Element
}

function outerHTML(node: Node): string {
  if (node.nodeType === 1) return (node as Element).outerHTML
  if (node.nodeType === 9) {
    const doc = node as Document
    const doctype = doc.doctype ? `<!DOCTYPE ${doc.doctype.name}>\n` : ''
    return doctype + (doc.documentElement?.outerHTML ?? '')
  }
  if (node.nodeType === 8) return `<!--${node.nodeValue ?? ''}-->`
  return node.nodeValue ?? node.textContent ?? ''
}

function documentOrder(a: Node, b: Node): number {
  if (a === b) return 0
  return a.compareDocumentPosition(b) & 4 ? -1 : 1
}

function searchNodes(doc: Document, query: string): Node[] {
  const results = new Set<Node>()
  const text = query.trim().toLowerCase()
  if (!text) return []

  try {
    doc.querySelectorAll(query).forEach((element) => results.add(element))
  } catch {
    // Not a valid selector, so only the text search applies.
  }

  const walker = doc.createTreeWalker(doc.documentElement ?? doc, 0x1 | 0x4 | 0x80)
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (results.size >= MAX_SEARCH_RESULTS) break
    if (node.nodeType === 1) {
      const element = node as Element
      if (isIgnored(element)) continue
      if (element.localName.includes(text)) results.add(element)
      else {
        for (const attribute of Array.from(element.attributes)) {
          if (
            attribute.name.toLowerCase().includes(text) ||
            attribute.value.toLowerCase().includes(text)
          ) {
            results.add(element)
            break
          }
        }
      }
    } else if ((node.nodeValue ?? '').toLowerCase().includes(text) && /\S/.test(node.nodeValue!)) {
      results.add(node)
    }
  }

  const ordered = Array.from(results).filter(
    (node) => !node.parentElement?.closest('hinano-devtools'),
  )
  return ordered.sort(documentOrder).slice(0, MAX_SEARCH_RESULTS)
}

/**
 * Page-side `DOM`, `CSS` and `Overlay` protocol domains behind the Elements panel. They give
 * page nodes stable ids, report mutations, read and edit nodes, attributes and inline styles,
 * resolve matched CSS rules, and draw the highlight overlay and element picker.
 *
 * {@link elementsPlugin} already includes it as its `agent`. Use it directly only when
 * assembling a custom agent with `createAgent`.
 *
 * @remarks
 * Large trees are sent in pieces: 150 children per node until more are requested, text nodes
 * cut at 10,000 characters, search results capped at 1000 and matched rules at 500. Selecting a
 * node defines `$0` in the page, and "Store as global variable" creates `temp1`, `temp2` and so
 * on.
 */
export const elementsDomain = defineDomain(({ target, store, emit }) => {
  const tracker = createNodeTracker(emit)
  const searches = new Map<string, Node[]>()
  let nextSearch = 1
  let inspected: Node | undefined
  let overlay: Overlay | undefined

  const doc = () => target.document

  const getOverlay = () =>
    (overlay ??= createOverlay(target as Window & typeof globalThis, {
      onPick(element) {
        try {
          emit('Overlay.inspectNodeRequested', { nodeId: tracker.push(element) })
        } catch {
          emit('Overlay.inspectModeCanceled', {})
        }
      },
      onCancel: () => emit('Overlay.inspectModeCanceled', {}),
    }))

  // Changes made through the panel are reported right away instead of after the throttle.
  const edit = <T>(run: () => T): T => {
    const result = run()
    tracker.flush()
    return result
  }

  function inspectedNode() {
    return inspected
  }

  // `$0` is a hidden getter on window, and a page's own `$0` is left alone.
  const defineInspected = () => {
    if (Object.getOwnPropertyDescriptor(target, INSPECTED) || INSPECTED in target) return
    Object.defineProperty(target, INSPECTED, {
      configurable: true,
      enumerable: false,
      get: inspectedNode,
    })
  }

  const removeInspected = () => {
    const existing = Object.getOwnPropertyDescriptor(target, INSPECTED)
    if (existing?.get === inspectedNode) delete (target as Record<string, unknown>)[INSPECTED]
    inspected = undefined
  }

  const dispose = () => {
    tracker.reset()
    searches.clear()
    overlay?.dispose()
    overlay = undefined
    removeInspected()
    store.releaseGroup(OBJECT_GROUP)
  }

  return {
    names: ['DOM', 'CSS', 'Overlay'],
    onDisable(name) {
      if (name === 'DOM') tracker.reset()
      if (name === 'Overlay') {
        overlay?.dispose()
        overlay = undefined
      }
    },
    dispose,
    handlers: {
      'DOM.getDocument': ({ depth }) => ({ root: tracker.getDocument(doc(), depth ?? 2) }),
      'DOM.requestChildNodes': ({ nodeId, depth, limit }) => {
        tracker.requestChildren(nodeId, depth ?? 1, limit)
        return {}
      },
      'DOM.querySelector': ({ nodeId, selector }) => {
        const found = (tracker.node(nodeId) as ParentNode).querySelector?.(selector)
        return { nodeId: found ? tracker.push(found) : 0 }
      },
      'DOM.querySelectorAll': ({ nodeId, selector }) => {
        const found = (tracker.node(nodeId) as ParentNode).querySelectorAll?.(selector) ?? []
        return {
          nodeIds: Array.from(found)
            .slice(0, MAX_SEARCH_RESULTS)
            .map((element) => tracker.push(element)),
        }
      },
      'DOM.performSearch': ({ query }) => {
        const searchId = String(nextSearch++)
        const results = searchNodes(doc(), query)
        searches.set(searchId, results)
        return { searchId, resultCount: results.length }
      },
      'DOM.getSearchResults': ({ searchId, fromIndex, toIndex }) => {
        const results = searches.get(searchId)
        if (!results) throw new Error('No search with given id')
        const nodeIds: number[] = []
        for (const node of results.slice(fromIndex, toIndex)) {
          try {
            nodeIds.push(tracker.push(node))
          } catch {
            nodeIds.push(0)
          }
        }
        return { nodeIds }
      },
      'DOM.discardSearchResults': ({ searchId }) => {
        searches.delete(searchId)
        return {}
      },
      'DOM.getOuterHTML': ({ nodeId }) => ({ outerHTML: outerHTML(tracker.node(nodeId)) }),
      'DOM.setOuterHTML': ({ nodeId, outerHTML: html }) =>
        edit(() => {
          asElement(tracker.node(nodeId)).outerHTML = html
          return {}
        }),
      'DOM.setAttributeValue': ({ nodeId, name, value }) =>
        edit(() => {
          setAttribute(asElement(tracker.node(nodeId)), name, value)
          return {}
        }),
      'DOM.setAttributesAsText': ({ nodeId, text, name }) =>
        edit(() => {
          const element = asElement(tracker.node(nodeId))
          const parsed = parseAttributes(text)
          if (name && !parsed.some(([key]) => key === name)) element.removeAttribute(name)
          for (const [key, value] of parsed) setAttribute(element, key, value)
          return {}
        }),
      'DOM.removeAttribute': ({ nodeId, name }) =>
        edit(() => {
          asElement(tracker.node(nodeId)).removeAttribute(name)
          return {}
        }),
      'DOM.setNodeValue': ({ nodeId, value }) =>
        edit(() => {
          tracker.node(nodeId).nodeValue = value
          return {}
        }),
      'DOM.removeNode': ({ nodeId }) =>
        edit(() => {
          const node = tracker.node(nodeId)
          if (node.nodeType === 9) throw new Error('Cannot remove the document')
          node.parentNode?.removeChild(node)
          return {}
        }),
      'DOM.scrollIntoViewIfNeeded': ({ nodeId }) => {
        const node = tracker.node(nodeId)
        const element = node.nodeType === 1 ? (node as Element) : node.parentElement
        element?.scrollIntoView({ block: 'center', inline: 'nearest' })
        return {}
      },
      'DOM.getBoxModel': ({ nodeId }) => ({ model: boxModel(tracker.node(nodeId)) }),
      'DOM.resolveNode': ({ nodeId, objectGroup }) => ({
        object: serialize(tracker.node(nodeId), store, {
          group: objectGroup ?? OBJECT_GROUP,
          preview: true,
        }),
      }),
      'DOM.requestNode': ({ objectId }) => {
        if (!store.has(objectId)) throw new Error('The object is no longer available')
        const value = store.get(objectId)
        if (!value || typeof (value as Node).nodeType !== 'number') {
          throw new Error('Object is not a node')
        }
        return { nodeId: tracker.push(value as Node) }
      },
      'DOM.storeAsGlobal': ({ nodeId }) => {
        const node = tracker.node(nodeId)
        let index = 1
        while (`temp${index}` in target) index++
        const name = `temp${index}`
        ;(target as Record<string, unknown>)[name] = node
        return { name }
      },
      'DOM.setInspectedNode': ({ nodeId }) => {
        inspected = tracker.node(nodeId)
        defineInspected()
        return {}
      },
      'CSS.getComputedStyleForNode': ({ nodeId }) => ({
        computedStyle: computedStyle(asElement(tracker.node(nodeId))),
      }),
      'CSS.getMatchedStylesForNode': ({ nodeId }) => {
        const element = asElement(tracker.node(nodeId))
        const style = (element as HTMLElement).style
        return {
          inlineStyle: style ? parseDeclarations(style.cssText) : undefined,
          matchedCSSRules: matchedRules(element),
        }
      },
      'CSS.setInlineStyle': ({ nodeId, text }) =>
        edit(() => {
          const style = (asElement(tracker.node(nodeId)) as HTMLElement).style
          if (!style) throw new Error('Element has no inline style')
          style.cssText = text
          return {}
        }),
      'Overlay.highlightNode': ({ nodeId }) => {
        getOverlay().highlight(tracker.node(nodeId))
        return {}
      },
      'Overlay.hideHighlight': () => {
        overlay?.hide()
        return {}
      },
      'Overlay.setInspectMode': ({ mode }) => {
        if (mode === 'none') {
          overlay?.setInspecting(false)
          overlay?.hide()
        } else {
          getOverlay().setInspecting(true)
        }
        return {}
      },
    },
  }
})
