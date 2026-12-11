/** Style of hinano's click-through elements on the page. Inline and important, so it wins. */
export const HOST_STYLE = [
  'all:initial',
  'display:block',
  'position:fixed',
  'top:0',
  'left:0',
  'width:0',
  'height:0',
  'overflow:visible',
  'visibility:visible',
  'opacity:1',
  'transform:none',
  'filter:none',
  'pointer-events:none',
  'z-index:2147483647',
]
  .map((rule) => `${rule}!important`)
  .join(';')

/** A click-through drawing surface above the page. */
export interface Layer {
  /** Creates an element styled through the CSSOM and adds it to the layer. */
  add(style: Partial<CSSStyleDeclaration>): HTMLElement
  /** Removes the layer and everything on it. */
  dispose(): void
}

/**
 * Creates a fixed, click-through `<hinano-rendering>` host with a shadow root, attached to
 * the page on first use. Page styles cannot reach what is drawn on it, and styles are set
 * through the CSSOM so a strict CSP cannot block them.
 *
 * @param doc - Page document.
 * @returns The layer.
 */
export function createLayer(doc: Document): Layer {
  let host: HTMLElement | undefined
  let root: ShadowRoot | undefined
  return {
    add(style) {
      if (!host) {
        host = doc.createElement('hinano-rendering')
        host.style.cssText = HOST_STYLE
        root = host.attachShadow({ mode: 'open' })
      }
      if (!host.isConnected) doc.documentElement.append(host)
      const element = doc.createElement('div')
      Object.assign(element.style, {
        position: 'fixed',
        left: '0',
        top: '0',
        boxSizing: 'border-box',
        pointerEvents: 'none',
        ...style,
      })
      root!.append(element)
      return element
    },
    dispose() {
      host?.remove()
      host = undefined
    },
  }
}
