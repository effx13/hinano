type Child = Node | string | number | false | null | undefined | Child[]

export type ElementProps<K extends keyof HTMLElementTagNameMap> = Partial<
  Omit<HTMLElementTagNameMap[K], 'style' | 'children'>
> & {
  style?: Partial<CSSStyleDeclaration> | string
  dataset?: Record<string, string>
  attrs?: Record<string, string | number | boolean | undefined>
  on?: { [E in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[E]) => void }
}

function append(parent: Node, child: Child, doc: Document): void {
  if (child === false || child === null || child === undefined) return

  if (Array.isArray(child)) {
    child.forEach((item) => append(parent, item, doc))
  } else if (typeof child === 'string' || typeof child === 'number') {
    parent.appendChild(doc.createTextNode(String(child)))
  } else {
    parent.appendChild(child)
  }
}

/**
 * Creates an element in a specific document. Text children are always
 * inserted as text, and `innerHTML` is ignored, so page data stays inert.
 */
export function hIn<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  props: ElementProps<K> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag)

  if (props) {
    const { style, dataset, attrs, on, ...rest } = props

    if (typeof style === 'string') el.setAttribute('style', style)
    else if (style) Object.assign(el.style, style)

    if (dataset) Object.assign(el.dataset, dataset)

    for (const [name, value] of Object.entries(attrs ?? {})) {
      if (value === false || value === undefined) continue
      el.setAttribute(name, value === true ? '' : String(value))
    }

    for (const [type, listener] of Object.entries(on ?? {})) {
      el.addEventListener(type, listener as EventListener)
    }

    for (const [key, value] of Object.entries(rest)) {
      if (key === 'innerHTML' || key === 'outerHTML') continue
      ;(el as unknown as Record<string, unknown>)[key] = value
    }
  }

  append(el, children, doc)

  return el
}

/**
 * Creates an element in the current document, like a tiny `createElement`.
 *
 * @example
 * h('button', { className: 'button', on: { click: reload } }, 'Reload')
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps<K> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  return hIn(document, tag, props, ...children)
}

/** Calls back with the element's size now and whenever it changes. */
export function observeSize(
  element: Element,
  callback: (size: { width: number; height: number }) => void,
): () => void {
  const win = element.ownerDocument.defaultView ?? window

  if (typeof win.ResizeObserver === 'function') {
    const observer = new win.ResizeObserver((entries) => {
      const rect = entries[entries.length - 1]?.contentRect
      if (rect) callback({ width: rect.width, height: rect.height })
    })
    observer.observe(element)

    return () => observer.disconnect()
  }

  const update = () => {
    const rect = element.getBoundingClientRect()
    callback({ width: rect.width, height: rect.height })
  }
  win.addEventListener('resize', update)
  update()

  return () => win.removeEventListener('resize', update)
}
