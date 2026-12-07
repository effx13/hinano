import { startQueries } from './queries'
import { links, router, startRouter } from './router'

const $ = (id: string) => document.getElementById(id)!

const nav = $('nav')
const buttons = links.map((link) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = link.label
  button.addEventListener('click', () => void router.navigate({ to: link.to }))
  nav.appendChild(button)
  return { button, link }
})

function renderRoute() {
  const { status, location, matches } = router.state
  const leaf = matches[matches.length - 1]
  $('route').textContent =
    `${location.pathname} · ${status} · ${leaf?.routeId ?? '-'} · ${leaf?.status ?? ''}`

  for (const { button, link } of buttons) {
    if (link.to === location.pathname) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  }
}

startQueries($('queries'), $('todos'), $('add-todo'))
startRouter(renderRoute)
