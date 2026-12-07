import 'preact/debug'
import { h, render } from 'preact'
import { useState } from 'preact/hooks'

function Counter(props: { label: string }) {
  const [count, setCount] = useState(3)
  return h(
    'button',
    { id: 'counter', onClick: () => setCount(count + 1) },
    `${props.label}: ${count}`,
  )
}

function App() {
  return h('main', null, [h('h1', null, 'Preact'), h(Counter, { label: 'Clicks' })])
}

render(h(App, null), document.getElementById('app')!)
