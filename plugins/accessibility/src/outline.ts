/** A heading or landmark on the page. */
export interface OutlineItem {
  element: Element
  kind: 'heading' | 'landmark'
  /** `h2` for headings, the role for landmarks. */
  type: string
  name: string
  /** Heading level, or how many landmarks the element is nested in. */
  depth: number
  problem: string
}

const ROLES: Record<string, string> = {
  header: 'banner',
  nav: 'navigation',
  main: 'main',
  aside: 'complementary',
  footer: 'contentinfo',
  section: 'region',
  form: 'form',
  search: 'search',
}
const LANDMARKS = Object.keys(ROLES).map((name) => ROLES[name]!)
const SECTIONING =
  'article,aside,main,nav,section,[role="article"],[role="complementary"],[role="main"],[role="navigation"],[role="region"]'

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

const labelOf = (element: Element): string => {
  const root = element.getRootNode() as Document | ShadowRoot
  const ids = clean(element.getAttribute('aria-labelledby'))
  const text = ids ? ids.split(' ').map((id) => root.getElementById?.(id)?.textContent ?? '') : []
  return clean(text.join(' ')) || clean(element.getAttribute('aria-label'))
}

const altText = (element: Element) =>
  Array.from(element.querySelectorAll('img[alt],svg[aria-label]'))
    .map((image) => image.getAttribute('alt') || image.getAttribute('aria-label'))
    .join(' ')

const nameOf = (element: Element) =>
  labelOf(element) || clean(element.textContent) || clean(altText(element))

const roleOf = (element: Element) => clean(element.getAttribute('role')).toLowerCase().split(' ')[0]

function headingLevel(element: Element): number {
  const role = roleOf(element)
  const native = /^h[1-6]$/.test(element.localName)
  if (role ? role !== 'heading' : !native) return 0
  const level = Number.parseInt(element.getAttribute('aria-level') ?? '', 10)
  if (level > 0) return level
  return native ? Number(element.localName[1]) : 2
}

function landmarkRole(element: Element): string {
  const explicit = roleOf(element)
  const role = explicit || ROLES[element.localName] || ''
  if (!LANDMARKS.includes(role)) return ''
  const unnamed = !labelOf(element) && !clean(element.getAttribute('title'))
  if ((role === 'region' || role === 'form') && unnamed) return ''
  const nested = !!element.parentElement?.closest(SECTIONING)
  if (!explicit && nested && (role === 'banner' || role === 'contentinfo')) return ''
  return role
}

const isHidden = (element: Element): boolean => {
  if (element.closest('[aria-hidden="true"],[hidden]')) return true
  const checkable = element as Element & { checkVisibility?: (options: object) => boolean }
  return checkable.checkVisibility?.({ visibilityProperty: true }) === false
}

/**
 * Lists the page's headings and landmarks in document order, looking into open shadow roots
 * and skipping hidden elements and hinano's own.
 */
export function collectOutline(doc: Document): OutlineItem[] {
  const items: OutlineItem[] = []
  let lastLevel = 0
  let mains = 0

  const visit = (parent: ParentNode, depth: number) => {
    for (const element of Array.from(parent.children)) {
      if (element.localName.startsWith('hinano-')) continue
      let inner = depth
      const level = headingLevel(element)
      const role = level ? '' : landmarkRole(element)
      if ((role || level) && !isHidden(element)) {
        if (level) {
          const name = nameOf(element)
          const skips = lastLevel > 0 && level > lastLevel + 1
          const problem = !name
            ? 'Empty heading'
            : skips
              ? `Skips from h${lastLevel} to h${level}`
              : ''
          lastLevel = level
          items.push({ element, kind: 'heading', type: `h${level}`, name, depth: level, problem })
        } else {
          const problem = role === 'main' && mains++ ? 'More than one main' : ''
          const name = labelOf(element)
          items.push({ element, kind: 'landmark', type: role, name, depth, problem })
          inner = depth + 1
        }
      }
      if (element.shadowRoot) visit(element.shadowRoot, inner)
      visit(element, inner)
    }
  }

  if (doc.body) visit(doc.body, 0)
  return items
}
