import type { AnyRouter, RouterState } from '@tanstack/router-core'

type State = Pick<RouterState, 'status' | 'location' | 'resolvedLocation' | 'matches'>

const EVENTS = ['onBeforeNavigate', 'onBeforeLoad', 'onLoad', 'onResolved', 'onRendered'] as const

export function stateChanged(previous: State, next: State): boolean {
  return (
    previous.status !== next.status ||
    previous.location !== next.location ||
    previous.resolvedLocation !== next.resolvedLocation ||
    previous.matches.length !== next.matches.length ||
    previous.matches.some((match, index) => match !== next.matches[index])
  )
}

// Router adapters keep state in different stores, so follow the router's own events and
// check for changes the events do not cover, such as a loader settling.
export function followRouter(
  router: AnyRouter,
  onState: (state: RouterState) => void,
  interval = 500,
): () => void {
  let last = router.state

  const update = () => {
    const next = router.state
    if (!stateChanged(last, next)) return
    last = next
    onState(next)
  }

  const offs = EVENTS.map((event) => router.subscribe(event, update))
  const timer = setInterval(update, interval)

  return () => {
    offs.forEach((off) => off())
    clearInterval(timer)
  }
}
