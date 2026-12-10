export function contains(ancestor: Node, node: Node): boolean {
  for (let current: Node | null = node; current;) {
    if (current === ancestor) return true
    current = current.parentNode ?? (current as Partial<ShadowRoot>).host ?? null
  }
  return false
}

export function markup(node: Node): string {
  if (node.nodeType === 1) return (node as Element).outerHTML
  if (node.nodeType === 8) return `<!--${node.nodeValue ?? ''}-->`
  return node.nodeValue ?? ''
}

export function inlineStyle(element: Element): CSSStyleDeclaration | undefined {
  return (element as HTMLElement).style as CSSStyleDeclaration | undefined
}

/** Splits `color: red; margin: 0 !important` into a map of property name to value text. */
export function parseStyle(text: string): Map<string, string> {
  const result = new Map<string, string>()
  const pattern = /\/\*[\s\S]*?\*\/|((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\([^()]*\)|[^;])+)/g
  for (const [, part] of text.matchAll(pattern)) {
    const colon = part?.indexOf(':') ?? -1
    const name = part?.slice(0, colon).trim()
    if (colon > 0 && name) result.set(name, part!.slice(colon + 1).trim())
  }
  return result
}

export function labelOf(element: Element): string {
  const id = element.id ? `#${element.id}` : ''
  const classes = Array.from(element.classList, (name) => `.${name}`)
  return element.localName + id + classes.slice(0, 3).join('')
}

function escape(name: string): string {
  return globalThis.CSS?.escape?.(name) ?? name
}

/** A selector that matches only this element within its document or shadow root. */
export function selectorOf(element: Element): string {
  const root = element.getRootNode() as ParentNode
  const unique = (selector: string) => {
    try {
      return root.querySelectorAll(selector).length === 1
    } catch {
      return false
    }
  }

  const path: string[] = []
  for (let current: Element | null = element; current; current = current.parentElement) {
    const tag = escape(current.localName)
    const id = `#${escape(current.id)}`
    const named = tag + Array.from(current.classList, (name) => `.${escape(name)}`).join('')
    const anchor = current.id && unique(id) ? id : unique(named) ? named : undefined
    if (anchor) {
      path.unshift(anchor)
      break
    }
    let index = 1
    let sibling = current.previousElementSibling
    for (; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === current.localName) index++
    }
    path.unshift(`${tag}:nth-of-type(${index})`)
  }
  return path.join(' > ')
}
