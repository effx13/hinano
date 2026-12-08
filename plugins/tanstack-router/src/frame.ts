import { frameGlobals, injectStyle } from '@hinano/plugin-kit'
import type { AnyRouter } from '@tanstack/router-core'
import { TanStackRouterDevtoolsPanelCore } from '@tanstack/router-devtools-core'
import { followRouter } from './follow'
import mobileCss from './frame.css?inline'
import type { RouterFrameGlobals } from './types'

const host = frameGlobals<RouterFrameGlobals>()

// goober takes the nonce for its <style> tag from this global.
;(window as { __nonce__?: string }).__nonce__ = host.styleNonce
injectStyle(document, mobileCss)

const panel = new TanStackRouterDevtoolsPanelCore({
  router: host.router,
  routerState: host.router.state,
  style: { height: '100%' },
})

const root = document.createElement('div')
root.className = 'hinano-tsr-root'
document.body.appendChild(root)
panel.mount(root)

const follow = (router: AnyRouter) => followRouter(router, (state) => panel.setRouterState(state))
let unfollow = follow(host.router)

host.setRouter = (router) => {
  unfollow()
  panel.setRouter(router)
  panel.setRouterState(router.state)
  unfollow = follow(router)
}

host.dispose = () => {
  unfollow()
  panel.unmount()
}
