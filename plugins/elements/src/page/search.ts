const MAX_SEARCH_RESULTS = 1000
const UI = 'hinano-devtools, hinano-overlay'

function documentOrder(a: Node, b: Node): number {
  if (a === b) return 0
  return a.compareDocumentPosition(b) & 4 ? -1 : 1
}

/** Nodes that match a selector or contain a text, in document order. */
export function searchNodes(doc: Document, query: string): Node[] {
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
    const { localName, attributes } = node as Element
    const content = attributes
      ? [localName, ...Array.from(attributes, ({ name, value }) => `${name}\n${value}`)].join('\n')
      : (node.nodeValue ?? '')
    if (/\S/.test(content) && content.toLowerCase().includes(text)) {
      results.add(node)
    }
  }

  const ordered = Array.from(results).filter(
    (node) => !(node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest(UI),
  )
  return ordered.sort(documentOrder).slice(0, MAX_SEARCH_RESULTS)
}
