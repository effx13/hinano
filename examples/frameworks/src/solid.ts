import { attachSolid } from '@hinano/solid'
import { createComponent, createSignal } from 'solid-js'
import { render } from 'solid-js/web'

function Counter(props: { label: string }) {
  const [count, setCount] = createSignal(3, { name: 'count' })
  const button = document.createElement('button')
  button.id = 'counter'
  button.onclick = () => setCount(count() + 1)
  const sync = () => (button.textContent = `${props.label}: ${count()}`)
  sync()
  setInterval(sync, 100)
  return button
}

function App() {
  const main = document.createElement('main')
  main.append(createComponent(Counter, { label: 'Clicks' }) as Node)
  return main
}

attachSolid()
render(() => createComponent(App, {}), document.getElementById('app')!)
