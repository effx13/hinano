import { frameGlobals, injectStyle } from '@hinano/plugin-kit'
import { TanstackQueryDevtoolsPanel } from '@tanstack/query-devtools'
import type { QueryFrameGlobals } from './types'
import mobileCss from './frame.css?inline'

const host = frameGlobals<QueryFrameGlobals>()

injectStyle(document, mobileCss)

const panel = new TanstackQueryDevtoolsPanel({
  client: host.client,
  onlineManager: host.onlineManager,
  queryFlavor: 'TanStack Query',
  version: '5',
  styleNonce: host.styleNonce,
  theme: host.theme ?? 'light',
})

const root = document.createElement('div')
root.className = 'hinano-tsqd-root'
document.body.appendChild(root)
panel.mount(root)

host.setTheme = (theme) => panel.setTheme(theme)
host.setClient = (client) => panel.setClient(client)
host.dispose = () => panel.unmount()
