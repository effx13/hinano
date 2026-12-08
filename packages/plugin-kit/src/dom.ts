type Child = Node | string | number | false | null | undefined | Child[]

/**
 * Props accepted by {@link h} and {@link hIn}. Any writable property of the element, such as
 * `className`, `value`, `disabled` or `title`, is assigned directly, plus the extras below.
 * `innerHTML` and `outerHTML` are ignored so page data can never be parsed as markup.
 */
export type ElementProps<K extends keyof HTMLElementTagNameMap> = Partial<
  Omit<HTMLElementTagNameMap[K], 'style' | 'children'>
> & {
  /**
   * Inline styles, as a CSS text string or an object of camelCase style properties. Both are
   * applied through the CSSOM, so they work on pages whose CSP forbids `style` attributes.
   */
  style?: Partial<CSSStyleDeclaration> | string
  /** `data-*` attributes, keyed in camelCase like `element.dataset`. */
  dataset?: Record<string, string>
  /**
   * Attributes set with `setAttribute`, for names that have no property, such as `aria-*` or
   * `role`. `true` sets an empty attribute; `false` and `undefined` skip it.
   */
  attrs?: Record<string, string | number | boolean | undefined>
  /** Event listeners added with `addEventListener`, keyed by event type. */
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
 * Creates an element in a specific document, like {@link h}. Use it for elements that live in
 * another document, such as an iframe created with {@link createFrame}, so they belong to the
 * right realm.
 *
 * @param doc - Document that creates the element and its text nodes.
 * @param tag - Tag name, such as `div`.
 * @param props - Properties, attributes, styles and listeners, or `null`.
 * @param children - Nodes, strings and numbers to append. Nested arrays are flattened, and
 * `false`, `null` and `undefined` are skipped, so conditional children work inline. Strings
 * are always inserted as text, so page data stays inert.
 * @returns The new element.
 *
 * @example
 * const frame = createFrame(container)
 * frame.body.append(hIn(frame.document, 'p', null, 'Inside the frame'))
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

    if (typeof style === 'string') el.style.cssText = style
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
 * Creates an element in the current document, like a tiny `createElement` for plugins that
 * do not use a UI framework.
 *
 * @param tag - Tag name, such as `div`.
 * @param props - Properties, attributes, styles and listeners, or `null`.
 * @param children - Nodes, strings and numbers to append. Nested arrays are flattened, and
 * `false`, `null` and `undefined` are skipped. Strings are always inserted as text, never
 * parsed as HTML.
 * @returns The new element.
 *
 * @example
 * h('button', { className: 'button', on: { click: reload } }, 'Reload')
 *
 * @example
 * h('ul', { attrs: { role: 'list' } }, items.map((item) => h('li', null, item.name)))
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps<K> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  return hIn(document, tag, props, ...children)
}

/**
 * Calls back with the element's content-box size whenever it changes, for layouts that need
 * to adapt to the panel size rather than the page viewport.
 *
 * Uses `ResizeObserver` from the element's own window, which reports the initial size shortly
 * after observing. Where `ResizeObserver` is missing, it falls back to window `resize` events
 * and reports the current border-box size synchronously right away.
 *
 * @param element - Element to measure.
 * @param callback - Receives the width and height in CSS pixels.
 * @returns A function that stops observing.
 *
 * @example
 * render(container) {
 *   return observeSize(container, ({ width }) => {
 *     container.classList.toggle('narrow', width < 480)
 *   })
 * }
 */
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
