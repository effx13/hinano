import type { BoxModel } from '@hinano/protocol'
import { isIgnored } from './nodes'

/** Left, top, right and bottom edges, or the widths of something along them. */
type Edges = number[]

interface Boxes {
  margin: Edges
  border: Edges
  padding: Edges
  content: Edges
}

const COLORS: Record<keyof Boxes, string> = {
  margin: 'rgba(246, 178, 107, 0.66)',
  border: 'rgba(255, 229, 153, 0.66)',
  padding: 'rgba(147, 196, 125, 0.55)',
  content: 'rgba(111, 168, 220, 0.66)',
}

const LAYERS = Object.keys(COLORS) as Array<keyof Boxes>

const TAP_SLOP = 10

const EVENTS =
  'touchstart touchmove touchend pointerdown pointerup pointermove mousedown mouseup mousemove click dblclick contextmenu keydown'.split(
    ' ',
  )

function inset(box: Edges, by: Edges): Edges {
  const [left = 0, top = 0, right = 0, bottom = 0] = box.map((edge, index) =>
    index < 2 ? edge + by[index]! : edge - by[index]!,
  )
  return [left, top, Math.max(left, right), Math.max(top, bottom)]
}

function sides(style: CSSStyleDeclaration, prefix: string, suffix = ''): Edges {
  return ['left', 'top', 'right', 'bottom'].map(
    (side) => parseFloat(style.getPropertyValue(`${prefix}-${side}${suffix}`)) || 0,
  )
}

function quad([left = 0, top = 0, right = 0, bottom = 0]: Edges): number[] {
  return [left, top, right, top, right, bottom, left, bottom]
}

// Offsets of the frames a node lives in, so iframe content lines up with the top viewport.
function frameOffset(node: Node): { x: number; y: number } {
  let x = 0
  let y = 0
  let win = node.ownerDocument?.defaultView
  while (win) {
    let frame: Element | null = null
    try {
      frame = win.frameElement
    } catch {
      break
    }
    if (!frame) break
    const rect = frame.getBoundingClientRect()
    x += rect.left + frame.clientLeft
    y += rect.top + frame.clientTop
    win = frame.ownerDocument.defaultView
  }
  return { x, y }
}

/** Margin, border, padding and content boxes of a node in top-level viewport coordinates. */
export function measure(node: Node): Boxes | undefined {
  const offset = frameOffset(node)
  const shift = (rect: DOMRect): Edges => [
    rect.left + offset.x,
    rect.top + offset.y,
    rect.right + offset.x,
    rect.bottom + offset.y,
  ]

  if (node.nodeType === 3) {
    const range = node.ownerDocument!.createRange()
    range.selectNodeContents(node)
    const rect = shift(range.getBoundingClientRect())
    return { margin: rect, border: rect, padding: rect, content: rect }
  }
  if (node.nodeType !== 1) return undefined

  const element = node as Element
  const win = element.ownerDocument.defaultView
  if (!win) return undefined
  const style = win.getComputedStyle(element)
  if (style.display === 'contents' || !element.getClientRects().length) return undefined

  const border = shift(element.getBoundingClientRect())
  const margin = inset(
    border,
    sides(style, 'margin').map((side) => -side),
  )
  const padding = inset(border, sides(style, 'border', '-width'))
  const content = inset(padding, sides(style, 'padding'))
  return { margin, border, padding, content }
}

/** The protocol box model of a node. */
export function boxModel(node: Node): BoxModel {
  const boxes = measure(node)
  if (!boxes) throw new Error('Could not compute box model')
  const [left = 0, top = 0, right = 0, bottom = 0] = boxes.border
  return {
    margin: quad(boxes.margin),
    border: quad(boxes.border),
    padding: quad(boxes.padding),
    content: quad(boxes.content),
    width: right - left,
    height: bottom - top,
  }
}

function describe(node: Node): string {
  if (node.nodeType !== 1) return '#text'
  const element = node as Element
  let text = element.localName
  if (element.id) text += `#${element.id}`
  const classes = element.getAttribute('class')?.trim()
  if (classes) text += `.${classes.split(/\s+/).slice(0, 3).join('.')}`
  return text
}

function fromDevtools(event: Event): boolean {
  return event.composedPath().some((target) => (target as Element).localName === 'hinano-devtools')
}

/** The deepest page element at a viewport point, entering open shadow roots and same-origin frames. */
export function elementAt(doc: Document, x: number, y: number): Element | undefined {
  let element = doc
    .elementsFromPoint(x, y)
    .find((candidate) => !isIgnored(candidate) && !candidate.closest('hinano-devtools'))

  while (element) {
    const shadow = element.shadowRoot
    if (shadow && shadow.mode === 'open') {
      const inner = shadow.elementFromPoint(x, y)
      if (inner && inner !== element && shadow.contains(inner)) {
        element = inner
        continue
      }
    }
    if (element.localName === 'iframe') {
      let inner: Document | null = null
      try {
        inner = (element as HTMLIFrameElement).contentDocument
      } catch {
        inner = null
      }
      if (inner) {
        const rect = element.getBoundingClientRect()
        const next = elementAt(
          inner,
          x - rect.left - element.clientLeft,
          y - rect.top - element.clientTop,
        )
        if (next) return next
      }
    }
    return element
  }
  return undefined
}

function swallow(event: Event) {
  event.preventDefault()
  event.stopImmediatePropagation()
}

export interface Overlay {
  highlight(node: Node): void
  hide(): void
  setInspecting(enabled: boolean): void
  dispose(): void
}

export interface OverlayOptions {
  onPick(node: Element): void
  onCancel(): void
}

// Important inline declarations win over any page stylesheet, even `!important` ones.
const HOST_STYLE =
  'all:initial;display:block;position:fixed;top:0;left:0;width:0;height:0;overflow:visible;visibility:visible;opacity:1;transform:none;filter:none;pointer-events:none;z-index:2147483646;'.replace(
    /;/g,
    '!important;',
  )

const BOX_STYLE = 'position:fixed;pointer-events:none;'
const LABEL_STYLE = `${BOX_STYLE}padding:2px 6px;border-radius:3px;background:#202124;color:#e8eaed;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis;`

/**
 * Draws highlight boxes in a fixed, click-through shadow DOM host and runs the tap-to-inspect
 * picker. Styles are written through the CSSOM so a strict CSP cannot block them.
 */
export function createOverlay(win: Window & typeof globalThis, options: OverlayOptions): Overlay {
  const doc = win.document
  let host: HTMLElement | undefined
  let current: Node | undefined
  let frame = 0
  let inspecting = false
  let touchStart: Pick<Touch, 'clientX' | 'clientY'> | undefined
  let swallowUntil = 0

  const draw = () => {
    frame = 0
    if (!current) return
    const boxes = measure(current)
    if (!host) {
      host = doc.createElement('hinano-overlay')
      host.style.cssText = HOST_STYLE
      const shadow = host.attachShadow({ mode: 'open' })
      for (let index = 0; index <= LAYERS.length; index++) shadow.append(doc.createElement('div'))
    }
    if (!host.isConnected) doc.documentElement.append(host)
    host.style.display = boxes ? 'block' : 'none'
    if (!boxes) return

    const [left = 0, top = 0, right = 0, bottom = 0] = boxes.border
    const parts = Array.from(host.shadowRoot!.children) as HTMLElement[]
    LAYERS.forEach((layer, index) => {
      const [x = 0, y = 0, endX = 0, endY = 0] = boxes[layer]
      const inner = boxes[LAYERS[index + 1]!]
      const widths = inner
        ? [inner[1]! - y, endX - inner[2]!, endY - inner[3]!, inner[0]! - x]
        : [0]
      const borders = widths.map((width) => `${Math.max(0, width)}px`).join(' ')
      parts[index]!.style.cssText =
        `${BOX_STYLE}box-sizing:border-box;left:${x}px;top:${y}px;width:${endX - x}px;height:${endY - y}px;border:0 solid ${COLORS[layer]};border-width:${borders};${inner ? '' : `background:${COLORS[layer]}`}`
    })

    const label = parts[LAYERS.length]!
    label.textContent = `${describe(current)}  ${Math.round(right - left)} × ${Math.round(bottom - top)}`
    const marginTop = boxes.margin[1]!
    const labelTop = marginTop < 28 ? boxes.margin[3]! + 4 : marginTop - 24
    label.style.cssText = `${LABEL_STYLE}top:${Math.min(Math.max(0, labelTop), win.innerHeight - 24)}px;left:${Math.min(Math.max(0, left), Math.max(0, win.innerWidth - 160))}px`
  }

  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(draw)
  }

  const highlight = (node: Node) => {
    const wasShown = !!current
    current = node
    draw()
    if (!wasShown) {
      win.addEventListener('scroll', schedule, { capture: true, passive: true })
      win.addEventListener('resize', schedule)
    }
  }

  const hide = () => {
    if (current) {
      win.removeEventListener('scroll', schedule, { capture: true })
      win.removeEventListener('resize', schedule)
    }
    current = undefined
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    host?.remove()
  }

  // Picker

  const pick = (x: number, y: number) => {
    const element = elementAt(doc, x, y)
    if (!element) return
    setInspecting(false)
    swallowUntil = Date.now() + 600
    highlight(element)
    options.onPick(element)
  }

  const onEvent = (event: Event) => {
    if (fromDevtools(event)) return

    if (!inspecting) {
      if (Date.now() < swallowUntil && (event.type === 'click' || event.type === 'mouseup')) {
        swallow(event)
      }
      return
    }

    const { type } = event
    const point = (event as TouchEvent).changedTouches?.[0] ?? (event as PointerEvent)
    const { clientX: x, clientY: y } = point
    const hover = () => {
      const element = elementAt(doc, x, y)
      if (element) highlight(element)
    }
    if (type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return
    if (/start|move/.test(type)) event.stopImmediatePropagation()
    else swallow(event)

    if (type === 'touchstart') {
      touchStart = point
      hover()
    } else if (type === 'touchmove') {
      if (touchStart && Math.hypot(x - touchStart.clientX, y - touchStart.clientY) > TAP_SLOP) {
        touchStart = undefined
      }
    } else if (type === 'click' || (type === 'touchend' && touchStart)) {
      pick(x, y)
    } else if (type === 'pointermove' && (event as PointerEvent).pointerType === 'mouse') {
      hover()
    } else if (type === 'keydown') {
      setInspecting(false)
      hide()
      options.onCancel()
    }
  }

  let listening = false

  const listen = (enabled: boolean) => {
    if (enabled === listening) return
    listening = enabled
    for (const type of EVENTS) {
      if (enabled) win.addEventListener(type, onEvent, { capture: true, passive: false })
      else win.removeEventListener(type, onEvent, { capture: true })
    }
  }

  const setInspecting = (enabled: boolean) => {
    inspecting = enabled
    touchStart = undefined
    // Listeners stay a moment after picking to swallow the click a tap synthesizes.
    if (enabled) listen(true)
    else win.setTimeout(() => !inspecting && listen(false), 700)
  }

  return {
    highlight,
    hide,
    setInspecting,
    dispose() {
      inspecting = false
      listen(false)
      hide()
    },
  }
}
