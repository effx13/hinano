const isHost = (element: Element) => element.localName.startsWith('hinano-')

/**
 * Counts the elements inside every open shadow root under `root`, at any depth, skipping
 * hinano's own hosts.
 *
 * @param root - Document or shadow root to search.
 * @returns The number of elements, not counting those outside shadow roots.
 */
export function countShadowElements(root: ParentNode): number {
  let count = 0
  for (const element of root.querySelectorAll('*')) {
    const shadow = element.shadowRoot
    if (!shadow || isHost(element)) continue
    count += shadow.querySelectorAll('*').length + countShadowElements(shadow)
  }
  return count
}

/**
 * Creates a counter of the page's elements, including open shadow roots and without
 * hinano's own UI.
 *
 * The light DOM is counted on every call. Shadow roots need a walk over every element, so
 * their count is reused for 5 seconds, or longer on pages where the walk is slow.
 *
 * @param doc - Page document.
 * @param now - Clock in milliseconds.
 * @returns A function that returns the current count.
 */
export function createElementCounter(doc: Document, now = () => performance.now()): () => number {
  let shadow = 0
  let next = -Infinity
  return () => {
    const started = now()
    if (started >= next) {
      shadow = countShadowElements(doc)
      const ended = now()
      next = ended + Math.max(5000, (ended - started) * 500)
    }
    let own = 0
    for (const element of doc.documentElement.children) if (isHost(element)) own++
    return doc.getElementsByTagName('*').length - own + shadow
  }
}
