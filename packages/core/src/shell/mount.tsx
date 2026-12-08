import { render } from 'solid-js/web'
import { injectStyle } from '@hinano/plugin-kit'
import { uiStyles } from '@hinano/ui/styles'
import type { Kernel } from '../kernel/kernel'
import shellStyles from '../styles/shell.css?inline'
import { KernelContext } from './context'
import { Devtools } from './devtools'

// `all` leaves `direction` and `unicode-bidi` alone, so an RTL page would still flip the UI.
const HOST_STYLE = [
  'all:initial',
  'direction:ltr',
  'unicode-bidi:isolate',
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
  'pointer-events:auto',
  'z-index:2147483647',
]
  .map((rule) => `${rule}!important`)
  .join(';')

const ISOLATED_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'beforeinput',
  'input',
  'change',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'paste',
  'copy',
  'cut',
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
  'focusin',
  'focusout',
]

const stop = (event: Event) => event.stopPropagation()

// Bubble phase only: capture listeners the page put on window or document still run first.
function isolate(host: HTMLElement): void {
  for (const type of ISOLATED_EVENTS) host.addEventListener(type, stop)
}

export function mount(container: HTMLElement, kernel: Kernel, nonce?: string): () => void {
  const host = document.createElement('hinano-devtools')
  // CSSOM writes are allowed under a strict CSP, unlike a style attribute.
  host.style.cssText = HOST_STYLE

  const shadow = host.attachShadow({ mode: 'open' })
  injectStyle(shadow, uiStyles + shellStyles, nonce)

  const root = document.createElement('div')
  shadow.append(root)
  kernel.attach(shadow)

  isolate(host)
  container.appendChild(host)

  const dispose = render(
    () => (
      <KernelContext.Provider value={kernel}>
        <Devtools />
      </KernelContext.Provider>
    ),
    root,
  )
  return () => {
    dispose()
    host.remove()
  }
}
