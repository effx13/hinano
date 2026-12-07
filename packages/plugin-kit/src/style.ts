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
 * Adds a stylesheet to a shadow root or document and returns a function that removes it.
 *
 * Plugin panels render inside the devtools shadow root, so their CSS must be injected into
 * `context.ui.root` rather than the page's `<head>`. Each call adds a separate sheet, so
 * inject once per render and remove it in the cleanup.
 *
 * @param root - `context.ui.root`, an iframe document, or any document or shadow root.
 * @param css - Stylesheet text.
 * @param nonce - CSP nonce for the `<style>` fallback. Pass `context.ui.nonce`.
 * @returns A function that removes exactly this sheet.
 *
 * @remarks
 * Uses constructable stylesheets (`adoptedStyleSheets`) where supported, so it also works on
 * pages whose Content Security Policy forbids inline styles. Older browsers, including iOS
 * Safari before 16.4, fall back to a `<style>` element that needs the nonce on such pages.
 * The sheet is created in the root's own window, which matters for iframes.
 *
 * @example
 * import css from './styles.css?inline'
 *
 * render(container, context) {
 *   const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
 *   const unmount = mountPanel(container)
 *   return () => {
 *     unmount()
 *     removeStyle()
 *   }
 * }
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
