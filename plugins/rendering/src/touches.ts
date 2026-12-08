import { createLayer } from './layer'

const SIZE = 40
const OPTIONS = { capture: true, passive: true } as const
const TYPES = [
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
]

/**
 * Draws a circle under every finger, pen or pressed mouse button. It only listens, in
 * capture phase and passively, so page events are never blocked or changed. Touches use
 * touch events, which keep coming while the page scrolls, unlike pointer events.
 *
 * @param win - Page window.
 * @returns A function that stops drawing and removes the circles.
 */
export function showTouches(win: Window): () => void {
  const layer = createLayer(win.document)
  const dots = new Map<string, HTMLElement>()

  const move = (id: string, x: number, y: number) => {
    let dot = dots.get(id)
    if (!dot) {
      dot = layer.add({
        width: `${SIZE}px`,
        height: `${SIZE}px`,
        margin: `-${SIZE / 2}px 0 0 -${SIZE / 2}px`,
        borderRadius: '50%',
        border: '2px solid rgba(26, 115, 232, 0.9)',
        background: 'rgba(26, 115, 232, 0.3)',
        boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.8)',
      })
      dots.set(id, dot)
    }
    dot.style.transform = `translate(${x}px, ${y}px)`
  }

  const end = (id: string) => {
    dots.get(id)?.remove()
    dots.delete(id)
  }

  const onEvent = (event: Event) => {
    if (event.type.startsWith('touch')) {
      const active = new Set<string>()
      const touches = (event as TouchEvent).touches
      for (let index = 0; index < touches.length; index++) {
        const touch = touches[index]!
        const id = `t${touch.identifier}`
        active.add(id)
        move(id, touch.clientX, touch.clientY)
      }
      for (const id of Array.from(dots.keys())) if (id[0] === 't' && !active.has(id)) end(id)
      return
    }
    const pointer = event as PointerEvent
    if (pointer.pointerType === 'touch') return
    const id = `p${pointer.pointerId}`
    const down = event.type === 'pointerdown' || (event.type === 'pointermove' && pointer.buttons)
    if (down) move(id, pointer.clientX, pointer.clientY)
    else end(id)
  }

  for (const type of TYPES) win.addEventListener(type, onEvent, OPTIONS)
  return () => {
    for (const type of TYPES) win.removeEventListener(type, onEvent, OPTIONS)
    dots.clear()
    layer.dispose()
  }
}
