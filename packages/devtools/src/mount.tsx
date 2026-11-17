import { render } from 'solid-js/web'
import { DevtoolsContext } from './context'
import type { DevtoolsContextValue } from './context'
import { Devtools } from './devtools'
import css from './styles/devtools.css?inline'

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

function isolate(host: HTMLElement): void {
  for (const type of ISOLATED_EVENTS) host.addEventListener(type, stop)
}

export function mount(container: HTMLElement, context: DevtoolsContextValue): () => void {
  const host = document.createElement('noah-devtools')
  host.setAttribute('style', HOST_STYLE)
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = css
  const root = document.createElement('div')
  shadow.append(style, root)
  context.attach(shadow)
  isolate(host)
  container.appendChild(host)
  const dispose = render(
    () => (
      <DevtoolsContext.Provider value={context}>
        <Devtools />
      </DevtoolsContext.Provider>
    ),
    root,
  )
  return () => {
    dispose()
    host.remove()
  }
}
