import { injectStyle } from '@hinano/plugin-kit'

// Important inline declarations win over any page stylesheet, even `!important` ones.
const HOST_STYLE = [
  'all:initial',
  'display:block',
  'position:fixed',
  'top:0',
  'left:0',
  'width:100%',
  'height:0',
  'overflow:visible',
  'visibility:visible',
  'opacity:1',
  'transform:none',
  'filter:none',
  'pointer-events:none',
  'z-index:2147483647',
]
  .map((rule) => `${rule}!important`)
  .join(';')

const CSS = `
.pill{box-sizing:border-box;position:absolute;top:calc(env(safe-area-inset-top, 0px) + 8px);left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;min-height:36px;padding:4px 4px 4px 12px;border:1px solid #5f6368;border-radius:18px;background:#202124;color:#fff;font:13px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;white-space:nowrap;box-shadow:0 2px 10px rgb(0 0 0 / .35);pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none}
.dot{width:8px;height:8px;border-radius:50%;background:#f28b82}
button{min-width:56px;height:28px;padding:0 12px;border:0;border-radius:14px;background:#f28b82;color:#202124;font:inherit;font-weight:600;cursor:pointer}
button:focus-visible{outline:2px solid #fff;outline-offset:1px}
`

const ISOLATED = [
  'click',
  'dblclick',
  'contextmenu',
  'mousedown',
  'mouseup',
  'mousemove',
  'pointerdown',
  'pointermove',
  'pointerup',
  'touchstart',
  'touchmove',
  'touchend',
  'wheel',
  'keydown',
  'keyup',
  'keypress',
  'focusin',
  'focusout',
]

/** The small bar over the page with what the recorder is doing and a stop button. */
export interface Indicator {
  /** Changes the text. */
  update(text: string): void
  remove(): void
}

/**
 * Shows the bar on the page, in its own `<hinano-recorder>` element with a shadow root. It can
 * be dragged out of the way.
 *
 * @param doc - Page document.
 * @param text - What is going on, such as "Recording".
 * @param onStop - Called when the stop button is tapped.
 * @param nonce - CSP nonce for its styles.
 */
export function showIndicator(
  doc: Document,
  text: string,
  onStop: () => void,
  nonce?: string,
): Indicator {
  const host = doc.createElement('hinano-recorder')
  host.style.cssText = HOST_STYLE
  const root = host.attachShadow({ mode: 'open' })
  injectStyle(root, CSS, nonce)
  const make = <K extends 'div' | 'span' | 'button'>(tag: K, className: string) => {
    const element = doc.createElement(tag)
    element.className = className
    return element
  }
  const pill = make('div', 'pill')
  const status = make('span', 'text')
  status.setAttribute('role', 'status')
  status.textContent = text
  const button = make('button', 'stop')
  button.type = 'button'
  button.textContent = 'Stop'
  button.addEventListener('click', onStop)
  pill.append(make('span', 'dot'), status, button)
  root.append(pill)

  let x = 0
  let y = 0
  pill.addEventListener('pointerdown', (event) => {
    if (event.target === button) return
    const startX = event.clientX - x
    const startY = event.clientY - y
    pill.setPointerCapture?.(event.pointerId)
    const move = (next: PointerEvent) => {
      const limitX = Math.max(0, (host.clientWidth - pill.offsetWidth) / 2)
      const limitY = (doc.defaultView?.innerHeight ?? 0) - pill.offsetTop - pill.offsetHeight
      x = Math.min(limitX, Math.max(-limitX, next.clientX - startX))
      y = Math.min(limitY, Math.max(0, next.clientY - startY))
      pill.style.transform = `translate(calc(-50% + ${x}px), ${y}px)`
    }
    const stop = () => {
      pill.removeEventListener('pointermove', move)
      pill.removeEventListener('pointerup', stop)
      pill.removeEventListener('pointercancel', stop)
    }
    pill.addEventListener('pointermove', move)
    pill.addEventListener('pointerup', stop)
    pill.addEventListener('pointercancel', stop)
  })
  for (const type of ISOLATED) host.addEventListener(type, (event) => event.stopPropagation())

  doc.documentElement.append(host)
  return {
    update(value) {
      if (status.textContent !== value) status.textContent = value
    },
    remove: () => host.remove(),
  }
}
