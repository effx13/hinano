import type { LinkStatus } from './model'

const HOST_STYLE = [
  'all:initial',
  'display:block',
  'position:fixed',
  'top:0',
  'left:0',
  'width:0',
  'height:0',
  'pointer-events:none',
  'z-index:2147483646',
]
  .map((rule) => `${rule}!important`)
  .join(';')

/** Outline color of each link status, also used for the legend. */
export const COLORS: Record<LinkStatus, string> = {
  used: '#1e8e3e',
  prefetched: '#1a73e8',
  candidate: '#a142f4',
  touched: '#e37400',
  none: '#80868b',
}

/** A link to outline. */
export interface OutlinedLink {
  element: Element
  status: LinkStatus
}

/** Click-through outlines over the links of a page. */
export interface Overlay {
  /** Replaces the outlined links. */
  set(links: readonly OutlinedLink[]): void
  /** Removes the outlines and stops following the page. */
  dispose(): void
}

const rectsOf = (element: Element): DOMRect[] => {
  const check = (element as { checkVisibility?: (options: object) => boolean }).checkVisibility
  if (check && !check.call(element, { visibilityProperty: true, opacityProperty: true })) return []
  const rects = element.childElementCount ? [] : Array.from(element.getClientRects())
  return rects.length > 1 ? rects : [element.getBoundingClientRect()]
}

/**
 * Draws an outline over each link, following scrolling and resizing. The outlines live in
 * the shadow root of a fixed `<hinano-prefetch>` element below hinano's own UI and let every
 * tap through. The page's elements are not changed.
 *
 * @param win - Window of the page.
 */
export function createOverlay(win: Window): Overlay {
  const doc = win.document
  const host = doc.createElement('hinano-prefetch')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = HOST_STYLE
  const root = host.attachShadow({ mode: 'open' })
  const boxes: HTMLElement[] = []
  let links: readonly OutlinedLink[] = []
  let frame = 0

  const draw = () => {
    frame = 0
    if (!host.isConnected) doc.documentElement.append(host)
    const visible = links.flatMap(({ element, status }) =>
      element.isConnected
        ? rectsOf(element)
            .filter(
              (rect) =>
                rect.width &&
                rect.height &&
                rect.bottom > 0 &&
                rect.right > 0 &&
                rect.top < win.innerHeight &&
                rect.left < win.innerWidth,
            )
            .map((rect) => ({ rect, status }))
        : [],
    )
    visible.forEach(({ rect, status }, index) => {
      let box = boxes[index]
      if (!box) {
        box = doc.createElement('div')
        Object.assign(box.style, {
          position: 'fixed',
          left: '0',
          top: '0',
          boxSizing: 'border-box',
          pointerEvents: 'none',
          borderRadius: '3px',
          boxShadow: '0 0 0 1px rgb(255 255 255 / 0.8)',
        })
        boxes.push(box)
        root.append(box)
      }
      box.dataset.status = status
      Object.assign(box.style, {
        width: `${rect.width + 4}px`,
        height: `${rect.height + 4}px`,
        transform: `translate(${rect.left - 2}px, ${rect.top - 2}px)`,
        border: `2px ${status === 'none' ? 'dashed' : 'solid'} ${COLORS[status]}`,
      })
    })
    boxes.splice(visible.length).forEach((box) => box.remove())
  }
  const schedule = () => {
    frame ||= win.requestAnimationFrame(draw)
  }
  const options = { passive: true, capture: true }
  win.addEventListener('scroll', schedule, options)
  win.addEventListener('resize', schedule)
  const timer = win.setInterval(schedule, 500)

  return {
    set(next) {
      links = next
      schedule()
    },
    dispose() {
      win.removeEventListener('scroll', schedule, options)
      win.removeEventListener('resize', schedule)
      win.clearInterval(timer)
      win.cancelAnimationFrame(frame)
      host.remove()
    },
  }
}
