/**
 * Whether a node belongs to hinano's own UI: inside, or equal to, an element whose tag name
 * starts with `hinano-`, such as the `<hinano-devtools>` host, also across shadow roots.
 *
 * @param node - A node from a performance entry, an event target, or `null`.
 * @returns `true` for hinano's nodes, `false` for page nodes and for `null`.
 *
 * @example
 * isOwnNode(document.querySelector('hinano-devtools')) // true
 * isOwnNode(document.body) // false
 */
export function isOwnNode(node: Node | null | undefined): boolean {
  let current: (Node & { localName?: string; host?: Node }) | null | undefined = node
  while (current) {
    if (current.localName?.startsWith('hinano-')) return true
    current = current.parentNode ?? current.host
  }
  return false
}

/** The part of a `layout-shift` entry that tells which elements moved. */
export interface ShiftSources {
  sources?: ReadonlyArray<{ node?: Node | null; currentRect: DOMRectReadOnly }>
}

/**
 * Whether one moved region of a layout shift belongs to hinano's own UI.
 *
 * Browsers report `node: null` for elements inside a shadow root, which is where hinano
 * renders, so a region without a node is hit-tested at its centre instead: it is hinano's
 * when the topmost element there is.
 *
 * @param source - An item of a `layout-shift` entry's `sources`.
 * @param doc - The document the entry came from.
 * @returns `true` when the region is hinano's.
 *
 * @remarks
 * The hit test uses the current layout, so a region hinano covered only at the time of the
 * shift, or covers only now, can be misjudged.
 */
export function isOwnSource(
  source: { node?: Node | null; currentRect: DOMRectReadOnly },
  doc: Document,
): boolean {
  if (source.node) return isOwnNode(source.node)
  const rect = source.currentRect
  return isOwnNode(doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
}

/**
 * Whether a layout shift moved nothing but hinano's own UI, so that it should not count
 * towards the page's CLS.
 *
 * @param entry - A `layout-shift` performance entry.
 * @param doc - The document the entry came from.
 * @returns `true` when the entry lists moved regions and every one is hinano's. Entries
 * without `sources` count as the page's.
 *
 * @see {@link isOwnSource} for how a region is judged.
 */
export function isOwnShift(entry: ShiftSources, doc: Document): boolean {
  const sources = entry.sources ?? []
  return sources.length > 0 && sources.every((source) => isOwnSource(source, doc))
}
