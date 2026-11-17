const clicks = document.getElementById('clicks')!
document.getElementById('target')!.addEventListener('click', () => {
  clicks.textContent = String(Number(clicks.textContent) + 1)
})

const items = document.getElementById('items')!
document.getElementById('add')!.addEventListener('click', () => {
  const item = document.createElement('li')
  item.textContent = `item ${items.children.length + 1}`
  items.append(item)
})

document.getElementById('log')!.addEventListener('click', () => {
  console.log(document.getElementById('title'))
})

const host = document.getElementById('shadow-host')!
const shadow = host.attachShadow({ mode: 'open' })
const inner = document.createElement('p')
inner.id = 'in-shadow'
inner.textContent = 'Inside an open shadow root'
shadow.append(inner)
