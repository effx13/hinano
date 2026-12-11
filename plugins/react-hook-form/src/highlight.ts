/** A box drawn over one page element at a time. */
export interface Highlight {
  /** Draws the box around an element, or removes it. `ms` removes it again after a while. */
  show(element: Element | undefined, ms?: number): void
  /** Removes the box and its listeners. */
  dispose(): void
}

// Important inline declarations win over any page stylesheet, even `!important` ones.
const important = (style: Record<string, string>) =>
  Object.entries(style)
    .map(([name, value]) => `${name}:${value}!important`)
    .join(';')

const STYLE = important({
  all: 'initial',
  display: 'block',
  position: 'fixed',
  'box-sizing': 'border-box',
  border: '2px solid #1a73e8',
  'border-radius': '4px',
  background: 'rgb(26 115 232 / 0.2)',
  'pointer-events': 'none',
  'z-index': '2147483646',
})

function visibleBox(element: Element): DOMRect | undefined {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const rect = current.getBoundingClientRect()
    if (rect.width && rect.height) return rect
  }
  return undefined
}

/** Creates a highlight for a document. It adds nothing to the page until it is shown. */
export function createHighlight(doc: Document): Highlight {
  const win = doc.defaultView!
  let box: HTMLElement | undefined
  let target: Element | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const clear = () => {
    clearTimeout(timer)
    box?.remove()
    box = undefined
    win.removeEventListener('scroll', place, true)
    win.removeEventListener('resize', place)
  }

  const place = () => {
    const rect = target?.isConnected ? visibleBox(target) : undefined
    if (!rect || !box) return clear()
    box.style.cssText = `${STYLE};${important({
      left: `${rect.left - 3}px`,
      top: `${rect.top - 3}px`,
      width: `${rect.width + 6}px`,
      height: `${rect.height + 6}px`,
    })}`
  }

  return {
    show(element, ms) {
      clear()
      target = element
      if (!element) return
      box = doc.createElement('hinano-react-hook-form')
      box.setAttribute('aria-hidden', 'true')
      doc.documentElement.append(box)
      win.addEventListener('scroll', place, true)
      win.addEventListener('resize', place)
      place()
      if (ms) timer = setTimeout(clear, ms)
    },
    dispose() {
      clear()
      target = undefined
    },
  }
}
