import type { Selectors } from './types'

const TEST_IDS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy']

const ROLES: Record<string, string> = {
  a: 'link',
  button: 'button',
  textarea: 'textbox',
  select: 'combobox',
  option: 'option',
  img: 'img',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
}

const INPUT_ROLES: Record<string, string> = {
  button: 'button',
  submit: 'button',
  reset: 'button',
  image: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  range: 'slider',
  number: 'spinbutton',
  search: 'searchbox',
  text: 'textbox',
  email: 'textbox',
  tel: 'textbox',
  url: 'textbox',
}

const NAMED_BY_CONTENT =
  /^(button|link|heading|option|checkbox|radio|switch|tab|menuitem|menuitemcheckbox|menuitemradio|treeitem)$/

type Root = Document | ShadowRoot

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

/**
 * Whether a node is hinano's own UI: an element whose name starts with `hinano-`, or a node
 * inside one, also across shadow roots.
 */
export function isOwn(node: unknown): boolean {
  let current = node as (Node & { localName?: string; host?: Node }) | null | undefined
  while (current) {
    if (current.localName?.startsWith('hinano-')) return true
    current = current.parentNode ?? current.host
  }
  return false
}

/** The ARIA role of an element: its `role` attribute, or the implicit role of common HTML. */
export function roleOf(element: Element): string {
  const explicit = clean(element.getAttribute('role')).split(' ')[0]
  if (explicit) return explicit
  const tag = element.localName
  if (tag === 'input') {
    const { type } = element as HTMLInputElement
    const role = Object.prototype.hasOwnProperty.call(INPUT_ROLES, type) ? INPUT_ROLES[type]! : ''
    return /^(textbox|searchbox)$/.test(role) && element.hasAttribute('list') ? 'combobox' : role
  }
  if (tag === 'a' && !element.hasAttribute('href')) return ''
  if (tag === 'select') {
    const select = element as HTMLSelectElement
    if (select.multiple || select.size > 1) return 'listbox'
  }
  return Object.prototype.hasOwnProperty.call(ROLES, tag) ? ROLES[tag]! : ''
}

function contentOf(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue ?? ''
  if (node.nodeType !== 1) return ''
  const element = node as Element
  const tag = element.localName
  if (element.getAttribute('aria-hidden') === 'true') return ''
  if (/^(script|style|noscript|input|select|textarea)$/.test(tag)) return ''
  const label = element.getAttribute('aria-label')
  if (label) return ` ${label} `
  if (tag === 'img') return ` ${element.getAttribute('alt') ?? ''} `
  return Array.from(element.childNodes, contentOf).join('')
}

/**
 * The accessible name of an element, a short version of the ARIA algorithm: `aria-labelledby`,
 * `aria-label`, `<label>`, `alt`, button text, `title` and `placeholder`.
 */
export function nameOf(element: Element): string {
  const root = element.getRootNode() as Root
  const ids = clean(element.getAttribute('aria-labelledby'))
  if (ids && root.getElementById) {
    const name = clean(
      ids
        .split(' ')
        .map((id) => root.getElementById(id)?.textContent ?? '')
        .join(' '),
    )
    if (name) return name
  }
  const label = clean(element.getAttribute('aria-label'))
  if (label) return label

  const tag = element.localName
  if (/^(input|select|textarea)$/.test(tag)) {
    const input = element as HTMLInputElement
    if (tag === 'input' && /^(button|submit|reset)$/.test(input.type)) {
      const value = clean(input.getAttribute('value'))
      if (value) return value
    }
    const labels = clean(Array.from(input.labels ?? [], contentOf).join(' '))
    if (labels) return labels
  }
  const alt = clean(element.getAttribute('alt'))
  if (alt) return alt
  if (NAMED_BY_CONTENT.test(roleOf(element))) {
    const text = clean(contentOf(element))
    if (text) return text
  }
  return clean(element.getAttribute('title')) || clean(element.getAttribute('placeholder'))
}

function walk(root: ParentNode, visit: (element: Element) => void): void {
  root.querySelectorAll('*').forEach((element) => {
    if (element.localName.startsWith('hinano-')) return
    visit(element)
    if (element.shadowRoot) walk(element.shadowRoot, visit)
  })
}

/** Every element of the page in document order, open shadow roots included, hinano's UI not. */
export function pageElements(doc: Document): Element[] {
  const found: Element[] = []
  walk(doc, (element) => found.push(element))
  return found
}

/** Splits an `aria/` selector into its name and, when it has one, its role. */
export function parseAria(selector: string): { name: string; role?: string } {
  let role: string | undefined
  const name = selector
    .replace(/^aria\//, '')
    .replace(
      /\[\s*(name|role)\s*=\s*(["'])(.*?)\2\s*\]/g,
      (_, key: string, _quote, value: string) => {
        if (key === 'name') return value
        role = value
        return ''
      },
    )
  return { name: clean(name), role }
}

function byAria(root: ParentNode, selector: string): Element[] {
  const { name, role } = parseAria(selector)
  const found: Element[] = []
  walk(root, (element) => {
    const own = roleOf(element)
    if (role ? own !== role : !own) return
    if (nameOf(element) === name) found.push(element)
  })
  return found
}

function byText(root: ParentNode, text: string): Element[] {
  const found: Element[] = []
  const visit = (element: Element): boolean => {
    if (/^(script|style|noscript|head|hinano-.*)$/.test(element.localName)) return false
    const children = Array.from(element.shadowRoot?.children ?? []).concat(
      Array.from(element.children),
    )
    const inside = children.filter(visit).length > 0
    const own = !inside && clean(element.textContent).includes(text)
    if (own) found.push(element)
    return inside || own
  }
  Array.from(root.children).forEach(visit)
  return found
}

function byXPath(root: Root, path: string): Element[] {
  const doc = root.nodeType === 9 ? (root as Document) : root.ownerDocument!
  const result = doc.evaluate(path, root, null, 7, null)
  return Array.from(
    { length: result.snapshotLength },
    (_, index) => result.snapshotItem(index) as Element,
  )
}

/**
 * Finds the elements one selector of a recording matches: CSS, `aria/Name[role="button"]`,
 * `text/Save`, `xpath/...` or `pierce/...`. hinano's own UI never matches.
 *
 * @param root - Document or shadow root to search.
 * @param selector - The selector.
 * @returns The matches in document order; none when the selector is invalid.
 */
export function query(root: Root, selector: string): Element[] {
  try {
    if (selector.startsWith('aria/')) return byAria(root, selector)
    if (selector.startsWith('text/')) return byText(root, clean(selector.slice(5)))
    if (selector.startsWith('xpath/')) {
      return byXPath(root, selector.slice(6)).filter((item) => !isOwn(item))
    }
    if (selector.startsWith('pierce/')) {
      const found: Element[] = []
      const css = selector.slice(7)
      walk(root, (element) => {
        if (element.matches(css)) found.push(element)
      })
      return found
    }
    return Array.from(root.querySelectorAll(selector)).filter((item) => !isOwn(item))
  } catch {
    return []
  }
}

function queryPath(doc: Document, path: readonly string[]): Element[] {
  let found: Element[] = []
  path.forEach((part, index) => {
    const roots: Root[] = index
      ? found.map((host) => host.shadowRoot).filter((root): root is ShadowRoot => !!root)
      : [doc]
    found = roots.flatMap((root) => query(root, part))
  })
  return found
}

/**
 * Finds the element a step refers to. Selectors are tried in order and the first that matches
 * exactly one element wins; when none does, the first match of any of them is used.
 *
 * @param doc - Page document.
 * @param selectors - The step's selectors.
 * @param usable - Elements to prefer, such as visible ones.
 * @returns The element, or `undefined` when nothing matches.
 */
export function resolve(
  doc: Document,
  selectors: Selectors,
  usable: (element: Element) => boolean = () => true,
): Element | undefined {
  let first: Element | undefined
  let hidden: Element | undefined
  for (const path of selectors) {
    const all = queryPath(doc, path)
    const good = all.filter(usable)
    if (good.length === 1) return good[0]
    first ??= good[0]
    hidden ??= all[0]
  }
  return first ?? hidden
}

/** All elements the first selector with any match finds. */
export function resolveAll(doc: Document, selectors: Selectors): Element[] {
  for (const path of selectors) {
    const found = queryPath(doc, path)
    if (found.length) return found
  }
  return []
}

const attribute = (name: string, value: string) =>
  `[${name}="${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"]`

const escapeId = (value: string) =>
  value
    .replace(/[^\w\u0080-\uffff-]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `)
    .replace(/^(-?)(\d)/, '$1\\3$2 ')

// Ids made by libraries, such as `:r1:` or `radix-3`, change between page loads.
const stable = (id: string) => !!id && !/[:«»]|\d{3,}|^(radix|headlessui|react-aria|mui)-/.test(id)

const only = (root: Root, selector: string, element: Element) => {
  const found = query(root, selector)
  return found.length === 1 && found[0] === element
}

function testId(element: Element): string | undefined {
  for (const name of TEST_IDS) {
    const value = element.getAttribute(name)
    if (value) return attribute(name, value)
  }
  return undefined
}

// A form's `id` property is the field named `id`, if there is one.
export const idOf = (element: Element): string => element.getAttribute('id') ?? ''

function anchor(root: Root, element: Element): string | undefined {
  const test = testId(element)
  if (test && only(root, test, element)) return test
  const own = idOf(element)
  const id = `#${escapeId(own)}`
  return stable(own) && only(root, id, element) ? id : undefined
}

function cssPath(root: Root, element: Element): string {
  const name = element.getAttribute('name')
  if (name) {
    const named = escapeId(element.localName) + attribute('name', name)
    if (only(root, named, element)) return named
  }
  let path = ''
  let current: Element | null = element
  while (current) {
    const { localName, parentNode, parentElement }: Element = current
    const found = current === element ? undefined : anchor(root, current)
    let part = found ?? escapeId(localName)
    const siblings = Array.from(parentNode?.children ?? []).filter(
      (item) => item.localName === localName,
    )
    if (!found && siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(current) + 1})`
    path = path ? `${part} > ${path}` : part
    if (found || localName === 'body') break
    current = parentElement
  }
  return path
}

function inRoot(root: Root, element: Element): string[] {
  const found: string[] = []
  const add = (selector: string | undefined) => {
    if (selector && !found.includes(selector) && only(root, selector, element)) found.push(selector)
  }
  const role = roleOf(element)
  const name = role && nameOf(element)
  if (name && name.length <= 80) add(`aria/${name}[role="${role}"]`)
  add(testId(element))
  const id = idOf(element)
  if (stable(id)) add(`#${escapeId(id)}`)
  if (!found.some((selector) => !isSpecial(selector))) found.push(cssPath(root, element))
  const editable =
    /^(input|select|textarea)$/.test(element.localName) ||
    (element as HTMLElement).isContentEditable
  const text = editable ? '' : clean(element.textContent)
  if (text && text.length <= 50) add(`text/${text}`)
  return found
}

const isSpecial = (selector: string) => /^(aria|text)\//.test(selector)

/**
 * Builds the selectors for an element, most robust first: ARIA role and name, test id, id or a
 * CSS path, then its text. Every one matches only this element when it is recorded.
 *
 * @param element - A page element, in the document or in open shadow roots.
 * @returns The selectors, each prefixed with the shadow hosts the element is inside.
 */
export function selectorsFor(element: Element): Selectors {
  const root = element.getRootNode() as Root
  const { host } = root as ShadowRoot
  // There is always a CSS selector, and for a host it is the form every replay tool handles.
  const prefix = host ? selectorsFor(host).find((path) => !isSpecial(path[path.length - 1]!))! : []
  return inRoot(root, element).map((selector) => [...prefix, selector])
}

/** A short label for a step's element, such as `Save` or `#email`. */
export function selectorLabel(selectors: Selectors | undefined): string {
  const path = selectors?.[0]
  const last = path?.[path.length - 1]
  if (!last) return ''
  return last.startsWith('aria/') ? parseAria(last).name : last.replace(/^text\//, '')
}
