function openDemoDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('hinano-demo', 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('users')) {
        const users = db.createObjectStore('users', { keyPath: 'id' })
        users.createIndex('by-name', 'name', { unique: false })
        users.createIndex('by-email', 'email', { unique: true })
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function put(db, store, value, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.objectStore(store).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function seedIndexedDb() {
  const db = await openDemoDb()
  const names = ['Ada', 'Grace', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia']
  for (let id = 1; id <= 120; id++) {
    const name = names[id % names.length]
    await put(db, 'users', {
      id,
      name: `${name} ${id}`,
      email: `user${id}@example.com`,
      roles: id % 3 ? ['reader'] : ['reader', 'admin'],
      createdAt: new Date(Date.UTC(2024, 0, id)),
    })
  }
  await put(db, 'settings', { theme: 'dark', fontSize: 14 }, 'appearance')
  await put(db, 'settings', true, 'notifications')
  db.close()
}

async function seedCaches() {
  if (!('caches' in window)) return
  const cache = await caches.open('demo-v1')
  await cache.put(
    '/api/profile.json',
    new Response(JSON.stringify({ name: 'Ada' }), {
      headers: { 'content-type': 'application/json' },
    }),
  )
  await cache.put('/demo.css', await fetch('/demo.css'))
  const images = await caches.open('images-v1')
  await images.put(
    '/logo.svg',
    new Response('<svg></svg>', { headers: { 'content-type': 'image/svg+xml' } }),
  )
}

function seedStorage() {
  localStorage.setItem('greeting', 'hello')
  localStorage.setItem('user', JSON.stringify({ id: 7, name: 'Ada', tags: ['admin', 'beta'] }))
  localStorage.setItem('counter', '0')
  sessionStorage.setItem('session-id', 'abc123')
  sessionStorage.setItem('cart', JSON.stringify([{ sku: 'A1', qty: 2 }]))
  document.cookie = 'theme=dark; path=/'
  document.cookie = 'visits=3; path=/'
  document.cookie = 'scoped=1; path=/nested'
}

const actions = {
  local: () => localStorage.setItem('counter', String(Number(localStorage.getItem('counter')) + 1)),
  session: () => sessionStorage.setItem('clicked-at', new Date().toISOString()),
  remove: () => localStorage.removeItem('greeting'),
  cookie: () => (document.cookie = `clicked=${Date.now()}; path=/`),
  idb: () =>
    openDemoDb().then((db) =>
      put(db, 'settings', Date.now(), 'last-click').finally(() => db.close()),
    ),
}

document.querySelector('.actions').addEventListener('click', (event) => {
  const action = event.target instanceof HTMLButtonElement && event.target.dataset.action
  if (action) actions[action]()
})

window.seeded = (async () => {
  seedStorage()
  await seedIndexedDb()
  await seedCaches()
  if ('serviceWorker' in navigator) await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  document.getElementById('status').textContent = 'Ready'
  return true
})()
