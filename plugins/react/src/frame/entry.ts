import './prepare'
import type { Theme } from '@hinano/plugin-kit'
import { frameGlobals, injectStyle } from '@hinano/plugin-kit'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createBridge, createStore, initialize } from 'react-devtools-inline/frontend'
import type { Wall } from '../wall'

const host = frameGlobals<{ wall: Wall; nonce?: string }>()

injectStyle(
  document,
  `#root { position: fixed; inset: 0; display: flex; flex-direction: column; }
   #root > * { flex: 1 1 auto; min-height: 0; }`,
  host.nonce,
)

const bridge = createBridge(window, host.wall)
const store = createStore(bridge, {
  supportsClickToInspect: true,
  supportsInspectMatchingDOMElement: true,
})
const DevTools = initialize(window, { bridge, store })

const container = document.createElement('div')
container.id = 'root'
document.body.appendChild(container)

const root = createRoot(container)

const render = (theme: Theme) =>
  root.render(
    createElement(DevTools, {
      browserTheme: theme,
      showTabBar: true,
      hideViewSourceAction: true,
    }),
  )

render(host.theme ?? 'light')

host.setTheme = render
host.dispose = () => root.unmount()
