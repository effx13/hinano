const output = document.getElementById('output')!
const show = (text: string) => (output.textContent = text)

let socket: WebSocket | undefined

const actions: Record<string, () => unknown> = {
  json: async () => show(JSON.stringify(await (await fetch('/api/json')).json())),
  post: async () => {
    const response = await fetch('/api/echo?source=button', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': 'demo-1' },
      body: JSON.stringify({ query: 'query Users { users { id } }', variables: { first: 10 } }),
    })
    show(await response.text())
  },
  form: async () => {
    const form = new FormData()
    form.append('name', 'Ada')
    form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'hello.txt')
    show(await (await fetch('/api/echo', { method: 'POST', body: form })).text())
  },
  xhr: () => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', '/api/echo?via=xhr')
    xhr.setRequestHeader('content-type', 'application/x-www-form-urlencoded')
    xhr.onload = () => show(xhr.responseText)
    xhr.send(new URLSearchParams({ a: '1', b: 'two' }))
  },
  html: async () => show(await (await fetch('/api/html')).text()),
  image: async () => show(`${(await (await fetch('/api/image.png')).blob()).size} bytes`),
  slow: async () => show(await (await fetch('/api/slow?ms=2000')).text()),
  abort: () => {
    const controller = new AbortController()
    fetch('/api/slow?ms=5000', { signal: controller.signal }).catch((error) => show(String(error)))
    setTimeout(() => controller.abort(), 300)
  },
  error: async () => show(await (await fetch('/api/error')).text()),
  offline: () => fetch('http://127.0.0.1:1/unreachable').catch((error) => show(String(error))),
  beacon: () =>
    show(String(navigator.sendBeacon('/api/beacon', JSON.stringify({ event: 'click' })))),
  websocket: () => {
    socket?.close()
    socket = new WebSocket(`ws://${location.host}/ws-echo`)
    socket.addEventListener('open', () => socket!.send(JSON.stringify({ hello: 'server' })))
    socket.addEventListener('message', (event) => show(String(event.data)))
  },
  events: () => {
    const source = new EventSource('/api/events')
    source.addEventListener('tock', (event) => show((event as MessageEvent).data))
    source.onmessage = (event) => show(event.data)
    setTimeout(() => source.close(), 1500)
  },
  img: () => {
    const image = new Image()
    image.src = `/api/image.png?t=${Date.now()}`
    document.body.append(image)
  },
  script: () => {
    const script = document.createElement('script')
    script.src = `/api/json?as=script&t=${Date.now()}`
    document.body.append(script)
  },
  navigate: () => history.pushState({}, '', `?page=${Date.now()}`),
}

document.querySelector('.actions')!.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest('button')?.dataset.action
  if (action) void actions[action]?.()
})

// Requests made while the page loads, before the devtools are opened.
void fetch('/api/json?boot=1')
void fetch('/api/error?boot=1')
