import type { BoxModel } from '@hinano/protocol'
import { isIgnored } from './nodes'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Sides {
  top: number
  right: number
  bottom: number
  left: number
}

interface Boxes {
  margin: Rect
  border: Rect
  padding: Rect
  content: Rect
}

const COLORS = {
  margin: 'rgba(246, 178, 107, 0.66)',
  border: 'rgba(255, 229, 153, 0.66)',
  padding: 'rgba(147, 196, 125, 0.55)',
  content: 'rgba(111, 168, 220, 0.66)',
}

const TAP_SLOP = 10

type Layer = keyof typeof COLORS

function px(value: string): number {
  return parseFloat(value) || 0
}

function inset(rect: Rect, by: Sides): Rect {
  return {
    x: rect.x + by.left,
    y: rect.y + by.top,
    width: Math.max(0, rect.width - by.left - by.right),
    height: Math.max(0, rect.height - by.top - by.bottom),
  }
}

function outset(rect: Rect, by: Sides): Rect {
  return inset(rect, {
    top: -by.top,
    right: -by.right,
    bottom: -by.bottom,
    left: -by.left,
  })
}

function sides(style: CSSStyleDeclaration, prefix: string, suffix = ''): Sides {
  return {
    top: px(style.getPropertyValue(`${prefix}-top${suffix}`)),
    right: px(style.getPropertyValue(`${prefix}-right${suffix}`)),
    bottom: px(style.getPropertyValue(`${prefix}-bottom${suffix}`)),
    left: px(style.getPropertyValue(`${prefix}-left${suffix}`)),
  }
}

function quad(rect: Rect): number[] {
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  return [rect.x, rect.y, right, rect.y, right, bottom, rect.x, bottom]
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
  const shift = (rect: DOMRect): Rect => ({
    x: rect.left + offset.x,
    y: rect.top + offset.y,
    width: rect.width,
    height: rect.height,
  })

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
  const margin = outset(border, sides(style, 'margin'))
  const padding = inset(border, sides(style, 'border', '-width'))
  const content = inset(padding, sides(style, 'padding'))
  return { margin, border, padding, content }
}

/** The protocol box model of a node. */
export function boxModel(node: Node): BoxModel {
  const boxes = measure(node)
  if (!boxes) throw new Error('Could not compute box model')
  return {
    margin: quad(boxes.margin),
    border: quad(boxes.border),
    padding: quad(boxes.padding),
    content: quad(boxes.content),
    width: boxes.border.width,
    height: boxes.border.height,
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

function place(box: HTMLElement, outer: Rect, inner: Rect | undefined) {
  Object.assign(box.style, {
    left: `${outer.x}px`,
    top: `${outer.y}px`,
    width: `${outer.width}px`,
    height: `${outer.height}px`,
  })
  if (!inner) return
  box.style.borderTopWidth = `${Math.max(0, inner.y - outer.y)}px`
  box.style.borderLeftWidth = `${Math.max(0, inner.x - outer.x)}px`
  box.style.borderRightWidth = `${Math.max(0, outer.x + outer.width - inner.x - inner.width)}px`
  box.style.borderBottomWidth = `${Math.max(0, outer.y + outer.height - inner.y - inner.height)}px`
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
const HOST_STYLE = [
  'all:initial',
  'display:block',
  'position:fixed',
  'top:0',
  'left:0',
  'width:0',
  'height:0',
  'overflow:visible',
  'visibility:visible',
  'opacity:1',
  'transform:none',
  'filter:none',
  'pointer-events:none',
  'z-index:2147483646',
]
  .map((rule) => `${rule}!important`)
  .join(';')

/**
 * Draws highlight boxes in a fixed, click-through shadow DOM host and runs the tap-to-inspect
 * picker. Styles are written through the CSSOM so a strict CSP cannot block them.
 */
export function createOverlay(win: Window & typeof globalThis, options: OverlayOptions): Overlay {
  const doc = win.document
  let host: HTMLElement | undefined
  let layers: Record<Layer, HTMLElement> | undefined
  let label: HTMLElement | undefined
  let current: Node | undefined
  let frame = 0
  let inspecting = false
  let touchStart: { x: number; y: number; moved: boolean } | undefined
  let swallowUntil = 0

  const create = () => {
    host = doc.createElement('hinano-overlay')
    host.style.cssText = HOST_STYLE
    const shadow = host.attachShadow({ mode: 'open' })

    const make = (layer: Layer) => {
      const box = doc.createElement('div')
      Object.assign(box.style, {
        position: 'fixed',
        boxSizing: 'border-box',
        borderStyle: 'solid',
        borderColor: COLORS[layer],
        borderWidth: '0',
        pointerEvents: 'none',
      })
      if (layer === 'content') box.style.background = COLORS.content
      shadow.append(box)
      return box
    }
    layers = {
      margin: make('margin'),
      border: make('border'),
      padding: make('padding'),
      content: make('content'),
    }

    label = doc.createElement('div')
    Object.assign(label.style, {
      position: 'fixed',
      padding: '2px 6px',
      borderRadius: '3px',
      background: '#202124',
      color: '#e8eaed',
      font: '11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      whiteSpace: 'nowrap',
      maxWidth: '90vw',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      pointerEvents: 'none',
    })
    shadow.append(label)
  }

  const draw = () => {
    frame = 0
    if (!current) return
    const boxes = measure(current)
    if (!host || !host.isConnected) {
      if (!host) create()
      doc.documentElement.append(host!)
    }
    host!.style.display = boxes ? 'block' : 'none'
    if (!boxes || !layers || !label) return

    place(layers.margin, boxes.margin, boxes.border)
    place(layers.border, boxes.border, boxes.padding)
    place(layers.padding, boxes.padding, boxes.content)
    place(layers.content, boxes.content, undefined)

    const { width, height } = boxes.border
    label.textContent = `${describe(current)}  ${Math.round(width)} × ${Math.round(height)}`
    const below = boxes.margin.y < 28
    const top = below ? boxes.margin.y + boxes.margin.height + 4 : boxes.margin.y - 24
    label.style.top = `${Math.min(Math.max(0, top), win.innerHeight - 24)}px`
    label.style.left = `${Math.min(Math.max(0, boxes.border.x), Math.max(0, win.innerWidth - 160))}px`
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

    switch (event.type) {
      case 'touchstart': {
        const touch = (event as TouchEvent).touches[0]
        if (touch) {
          touchStart = { x: touch.clientX, y: touch.clientY, moved: false }
          const element = elementAt(doc, touch.clientX, touch.clientY)
          if (element) highlight(element)
        }
        event.stopImmediatePropagation()
        return
      }
      case 'touchmove': {
        const touch = (event as TouchEvent).touches[0]
        if (touch && touchStart) {
          const distance = Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y)
          if (distance > TAP_SLOP) touchStart.moved = true
        }
        event.stopImmediatePropagation()
        return
      }
      case 'touchend': {
        const touch = (event as TouchEvent).changedTouches[0]
        const start = touchStart
        touchStart = undefined
        swallow(event)
        if (touch && start && !start.moved) pick(touch.clientX, touch.clientY)
        return
      }
      case 'mousemove':
      case 'pointermove': {
        const pointer = event as PointerEvent
        if (event.type === 'pointermove' && pointer.pointerType === 'mouse') {
          const element = elementAt(doc, pointer.clientX, pointer.clientY)
          if (element) highlight(element)
        }
        event.stopImmediatePropagation()
        return
      }
      case 'click': {
        swallow(event)
        const mouse = event as MouseEvent
        pick(mouse.clientX, mouse.clientY)
        return
      }
      case 'keydown':
        if ((event as KeyboardEvent).key === 'Escape') {
          swallow(event)
          setInspecting(false)
          hide()
          options.onCancel()
        }
        return
      default:
        swallow(event)
    }
  }

  const EVENTS = [
    'touchstart',
    'touchmove',
    'touchend',
    'pointerdown',
    'pointerup',
    'pointermove',
    'mousedown',
    'mouseup',
    'mousemove',
    'click',
    'dblclick',
    'contextmenu',
    'keydown',
  ]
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
