import { collectTabOrder, MAX_STOPS } from './tab-order'

const REFRESH_MS = 500
const SVG = 'http://www.w3.org/2000/svg'

// Important inline declarations win over any page stylesheet, even `!important` ones.
const HOST_STYLE = [
  'all:initial',
  'display:block',
  'position:fixed',
  'top:0',
  'left:0',
  'width:0',
  'height:0',
  'overflow:visible',
  'pointer-events:none',
  'z-index:2147483646',
]
  .map((rule) => `${rule}!important`)
  .join(';')

const MARK: Partial<CSSStyleDeclaration> = {
  position: 'fixed',
  left: '0',
  top: '0',
  boxSizing: 'border-box',
  minWidth: '20px',
  height: '20px',
  padding: '0 4px',
  border: '1px solid #fff',
  borderRadius: '10px',
  color: '#fff',
  font: '600 11px/18px sans-serif',
  textAlign: 'center',
  pointerEvents: 'none',
}

/** Numbered markers over the page's tab stops. */
export interface TabOrderOverlay {
  /** Draws or clears the markers. */
  toggle(on: boolean): void
  /** Clears the markers and removes every listener. */
  dispose(): void
}

/**
 * Creates the tab order overlay. While on, it follows scrolling and resizing and looks for
 * changed tab stops twice a second.
 *
 * @param doc - Page document.
 * @param onCount - Called with the number of tab stops whenever it changes.
 */
export function createTabOrderOverlay(
  doc: Document,
  onCount: (count: number) => void,
): TabOrderOverlay {
  let stop: (() => void) | undefined

  const start = () => {
    const win = doc.defaultView!
    const host = doc.createElement('hinano-accessibility')
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText = HOST_STYLE
    const root = host.attachShadow({ mode: 'open' })
    const svg = doc.createElementNS(SVG, 'svg') as SVGSVGElement
    Object.assign(svg.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
    })
    const line = doc.createElementNS(SVG, 'polyline')
    line.setAttribute('fill', 'none')
    line.setAttribute('stroke', '#1a73e8')
    line.setAttribute('stroke-width', '2')
    svg.append(line)
    root.append(svg)

    let stops: Element[] = []
    let count = -1
    let frame = 0
    const marks: HTMLElement[] = []

    const makeMark = (index: number) => {
      const mark = doc.createElement('div')
      Object.assign(mark.style, MARK)
      mark.textContent = String(index + 1)
      root.append(mark)
      return mark
    }

    const draw = () => {
      frame = 0
      const points: string[] = []
      const rects = stops.map((element) => element.getBoundingClientRect())
      rects.forEach((rect, index) => {
        const mark = (marks[index] ??= makeMark(index))
        const drawn = rect.width > 0 || rect.height > 0
        const x = Math.max(0, Math.round(rect.left))
        const y = Math.round(rect.top)
        mark.style.background = (stops[index] as HTMLElement).tabIndex > 0 ? '#b3261e' : '#1a73e8'
        mark.style.transform = `translate(${x}px,${y}px)`
        mark.style.display = drawn ? 'block' : 'none'
        if (drawn) points.push(`${x + 10},${y + 10}`)
      })
      marks.splice(rects.length).forEach((mark) => mark.remove())
      line.setAttribute('points', points.join(' '))
    }
    const schedule = () => {
      frame ||= win.requestAnimationFrame(draw)
    }
    const refresh = () => {
      if (!host.isConnected) doc.documentElement.append(host)
      const all = collectTabOrder(doc)
      stops = all.slice(0, MAX_STOPS)
      if (all.length !== count) onCount((count = all.length))
      schedule()
    }

    doc.addEventListener('scroll', schedule, { capture: true, passive: true })
    win.addEventListener('resize', schedule)
    const timer = win.setInterval(refresh, REFRESH_MS)
    refresh()

    return () => {
      doc.removeEventListener('scroll', schedule, { capture: true })
      win.removeEventListener('resize', schedule)
      win.clearInterval(timer)
      win.cancelAnimationFrame(frame)
      host.remove()
    }
  }

  const toggle = (on: boolean) => {
    if (on) stop ??= start()
    else {
      stop?.()
      stop = undefined
    }
  }

  return { toggle, dispose: () => toggle(false) }
}
