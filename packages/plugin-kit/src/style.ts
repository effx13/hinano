type StyleRoot = (ShadowRoot | Document) & { adoptedStyleSheets?: CSSStyleSheet[] }

function isDocument(node: Node): node is Document {
  return node.nodeType === 9
}

function canAdopt(root: StyleRoot, win: (Window & typeof globalThis) | null): boolean {
  return (
    !!win &&
    Array.isArray(root.adoptedStyleSheets) &&
    typeof win.CSSStyleSheet === 'function' &&
    'replaceSync' in win.CSSStyleSheet.prototype
  )
}

/**
 * Adds a stylesheet to a shadow root or document and returns a function that
 * removes it. Uses constructable stylesheets where supported, so it also works
 * on pages with a strict Content Security Policy. Older browsers fall back to a
 * `<style>` tag carrying `nonce` (pass `context.ui.nonce`).
 */
export function injectStyle(root: ShadowRoot | Document, css: string, nonce?: string): () => void {
  const target = root as StyleRoot
  const doc = isDocument(root) ? root : root.ownerDocument
  const win = doc.defaultView as (Window & typeof globalThis) | null

  if (canAdopt(target, win)) {
    // The sheet must come from the same realm as the root, which matters for iframes.
    const sheet = new win!.CSSStyleSheet()
    sheet.replaceSync(css)
    target.adoptedStyleSheets = [...target.adoptedStyleSheets!, sheet]

    return () => {
      target.adoptedStyleSheets = target.adoptedStyleSheets!.filter((item) => item !== sheet)
    }
  }

  const style = doc.createElement('style')
  if (nonce) style.setAttribute('nonce', nonce)
  style.textContent = css

  const parent = isDocument(root) ? root.head || root.documentElement : root
  parent.appendChild(style)

  return () => style.remove()
}
