/** How many tab stops are numbered and listed at most. */
export const MAX_STOPS = 300

const FOCUSABLE =
  'a[href],area[href],button,input,select,textarea,iframe,audio[controls],video[controls],summary,[contenteditable],[tabindex]'

interface Stop {
  element?: Element
  order: number
  inner: Element[]
}

/** Whether an element is rendered, so the browser can focus it. */
export function isRendered(element: Element): boolean {
  if (!element.getClientRects().length) return false
  return getComputedStyle(element).visibility === 'visible'
}

function skippedRadio(element: Element): boolean {
  const radio = element as HTMLInputElement
  if (radio.localName !== 'input' || radio.type !== 'radio' || !radio.name || radio.checked) {
    return false
  }
  const root = radio.getRootNode() as Document | ShadowRoot
  const group = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="radio"]')).filter(
    (other) => other.name === radio.name && other.form === radio.form && !other.disabled,
  )
  return group.some((other) => other.checked) || group[0] !== radio
}

function isFocusable(element: Element, rendered: (element: Element) => boolean): boolean {
  if (!element.matches(FOCUSABLE) || element.matches(':disabled')) return false
  if (!((element as HTMLElement).tabIndex >= 0)) return false
  if (element.localName === 'summary' && !element.hasAttribute('tabindex')) {
    const details = element.parentElement
    if (details?.localName !== 'details' || details.querySelector('summary') !== element) {
      return false
    }
  }
  return !skippedRadio(element) && rendered(element)
}

function topDialog(doc: Document): Element | undefined {
  return Array.from(doc.querySelectorAll('dialog[open]'))
    .filter((dialog) => {
      try {
        return dialog.matches(':modal')
      } catch {
        return false
      }
    })
    .pop()
}

/**
 * Elements the Tab key moves through, in order: positive `tabindex` values first, then
 * document order, with each shadow root and slot ordered on its own. Skips disabled, inert
 * and hidden elements, and hinano's own. While a modal dialog is open, only its elements count.
 */
export function collectTabOrder(doc: Document, rendered = isRendered): Element[] {
  const scope = (roots: readonly Element[]): Element[] => {
    const stops: Stop[] = []

    const visit = (element: Element) => {
      if (element.localName.startsWith('hinano-') || element.hasAttribute('inert')) return
      const focusable = isFocusable(element, rendered)
      const order = focusable ? (element as HTMLElement).tabIndex : 0
      if (element.shadowRoot) {
        const closed = Number(element.getAttribute('tabindex')) < 0
        const inner = closed ? [] : scope(Array.from(element.shadowRoot.children))
        stops.push({ element: focusable ? element : undefined, order, inner })
        return
      }
      const assigned =
        element.localName === 'slot' ? (element as HTMLSlotElement).assignedElements() : []
      if (assigned.length) {
        stops.push({ order: 0, inner: scope(assigned) })
        return
      }
      if (focusable) stops.push({ element, order, inner: [] })
      Array.from(element.children).forEach(visit)
    }

    roots.forEach(visit)
    const weight = (stop: Stop) => (stop.order > 0 ? stop.order : Number.MAX_VALUE)
    return stops
      .sort((a, b) => weight(a) - weight(b))
      .flatMap((stop) => (stop.element ? [stop.element, ...stop.inner] : stop.inner))
  }

  const root = topDialog(doc) ?? doc.body
  return root ? scope([root]) : []
}
