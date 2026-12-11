/** IndexedDB browsing with seeded data, Cache Storage and service workers. */
export async function testDatabases(page) {
  const { evaluate, waitFor, tap, texts, check, screenshot, root } = page

  await page.showPanel('Resources')
  await tap('.rs .subtab', 'IndexedDB')
  await waitFor(`${root}.querySelector('.rs .rs-row')`)
  await check('lists databases', async () => (await texts('.rs .rs-row')).includes('hinano-demo'))

  await tap('.rs .rs-row', 'hinano-demo')
  await waitFor(`${root}.querySelectorAll('.rs .rs-row').length === 2`)
  const stores = await texts('.rs .rs-row .rs-row-main > span:first-child')
  await check('lists object stores', stores.join(',') === 'settings,users', stores.join(','))
  await check('shows the database version', async () =>
    (await texts('.rs .rs-meta')).includes('Version 2'),
  )

  await tap('.rs .rs-row .rs-row-main > span:first-child', 'users')
  await waitFor(`${root}.querySelectorAll('.rs .rs-entry').length > 0`)
  await check(
    'pages entries',
    async () => (await texts('.rs .rs-pager-label'))[0] === '1–50 of 120',
    async () => (await texts('.rs .rs-pager-label'))[0],
  )
  await check(
    'renders 50 rows',
    async () => (await evaluate(`${root}.querySelectorAll('.rs .rs-entry').length`)) === 50,
  )

  await tap('.rs .rs-entry .tree-label')
  const expanded = await waitFor(
    `[...${root}.querySelectorAll('.rs .rs-entry .tree-children .p-name')].map((node) => node.textContent).join(',')`,
  )
  await check(
    'expands a value as an object tree',
    /email/.test(expanded) && /roles/.test(expanded),
    expanded,
  )
  await screenshot('indexeddb')

  await tap('.rs .icon-button', 'Next page')
  await check(
    'next page',
    async () =>
      !!(await waitFor(
        `${root}.querySelector('.rs .rs-pager-label').textContent === '51–100 of 120'`,
      )),
  )
  const firstKey = await evaluate(`${root}.querySelector('.rs .rs-entry-key').textContent`)
  await check('next page starts at key 51', firstKey === '51', firstKey)

  await evaluate(`(() => {
    const select = ${root}.querySelector('.rs .rs-subbar select')
    select.value = 'by-name'
    select.dispatchEvent(new Event('change'))
  })()`)
  const indexKey = await waitFor(
    `(() => { const text = ${root}.querySelector('.rs .rs-entry-key').textContent; return text.startsWith('"') && text })()`,
  )
  await check(
    'reads through an index',
    /^"Ada \d+"→ \d+$/.test(indexKey.replace(/\s+→/, '→')),
    indexKey,
  )

  await tap('.rs .rs-entry .icon-button', 'Delete entry')
  await check(
    'deletes an entry',
    async () =>
      !!(await waitFor(
        `${root}.querySelector('.rs .rs-pager-label').textContent === '1–50 of 119'`,
      )),
  )

  await tapPage(page)
  await tap('.rs .toolbar .icon-button', 'Back')
  await tap('.rs .rs-row .rs-row-main > span:first-child', 'settings')
  await check(
    'page writes to IndexedDB show after refresh',
    async () =>
      !!(await waitFor(
        `[...${root}.querySelectorAll('.rs .rs-entry-key')].some((node) => node.textContent === '"last-click"')`,
      )),
  )

  await tap('.rs .rs-danger', 'Clear')
  await tap('.rs .rs-danger', 'Clear store?')
  await check(
    'clears a store',
    async () =>
      !!(await waitFor(`${root}.querySelector('.rs .rs-pager-label').textContent === '0 entries'`)),
  )

  await tap('.rs .toolbar .icon-button', 'Back')
  await evaluate(
    `new Promise((resolve) => { const request = indexedDB.open('hinano-demo'); request.onsuccess = () => { window.heldDb = request.result; resolve(true) } })`,
  )
  await tap('.rs .rs-danger', 'Delete database')
  await tap('.rs .rs-danger', 'Delete?')
  await check(
    'reports a delete blocked by an open connection',
    async () =>
      !!(await waitFor(
        `${root}.querySelector('.rs .rs-notice:not(.rs-notice-error)')?.textContent.includes('still has this database open')`,
      )),
  )
  await evaluate(`window.heldDb.close()`)
  await tap('.rs .toolbar .icon-button', 'Back')
  await check(
    'deletes the database',
    async () =>
      !!(await waitFor(
        `!(${root}.querySelector('.rs .rs-trail').textContent.includes('hinano-demo')) && ![...${root}.querySelectorAll('.rs .rs-row')].some((row) => row.textContent.includes('hinano-demo'))`,
      )),
  )
  await check(
    'database is gone from the page',
    async () =>
      (await evaluate(
        `indexedDB.databases().then((list) => list.some((db) => db.name === 'hinano-demo'))`,
      )) === false,
  )

  await tap('.rs .subtab', 'Cache')
  await waitFor(`${root}.querySelectorAll('.rs .rs-row').length >= 2`)
  await check(
    'lists caches',
    async () => (await texts('.rs .rs-row')).join(',') === 'demo-v1,images-v1',
  )
  await tap('.rs .rs-row', 'demo-v1')
  await waitFor(`${root}.querySelectorAll('.rs .rs-entry').length === 2`)
  const urls = await texts('.rs .rs-url')
  await check(
    'lists cache entries',
    urls.includes('/api/profile.json') && urls.includes('/demo.css'),
    urls.join(','),
  )
  await check('shows response details', async () =>
    (await texts('.rs .rs-row-sub')).some((text) => text.includes('application/json')),
  )
  await screenshot('cache')
  await tap('.rs .rs-open')
  await check(
    'shows the cached body',
    async () => !!(await waitFor(`${root}.querySelector('.rs .section .tree')`)),
  )
  await check('shows the cached headers', async () =>
    (await texts('.rs .kv dt')).includes('content-type'),
  )
  await screenshot('cache-entry')
  await tap('.rs .toolbar .icon-button', 'Back')
  await tap('.rs .filter')
  await page.type('css')
  await check(
    'filters cache entries by path',
    async () =>
      !!(await waitFor(
        `[...${root}.querySelectorAll('.rs .rs-url')].map((node) => node.textContent).join() === '/demo.css'`,
      )),
  )
  await page.selectAll()
  await page.key('Backspace', 'Backspace', 8)
  await waitFor(`${root}.querySelectorAll('.rs .rs-entry').length === 2`)
  await tap('.rs .rs-entry .icon-button', 'Delete entry')
  await check(
    'deletes a cache entry',
    async () => !!(await waitFor(`${root}.querySelectorAll('.rs .rs-entry').length === 1`)),
  )
  await tap('.rs .rs-danger', 'Delete cache')
  await tap('.rs .rs-danger', 'Delete?')
  await check(
    'deletes a cache',
    async () =>
      !!(await waitFor(
        `(${root}.querySelector('.rs .rs-trail').textContent === 'Cache Storage') && [...${root}.querySelectorAll('.rs .rs-row')].map((row) => row.textContent).join() === 'images-v1'`,
      )),
  )

  await tap('.rs .subtab', 'Storage')
  await waitFor(`${root}.querySelector('.rs .rs-url')`)
  await check('lists service workers', async () =>
    (await texts('.rs .rs-url')).includes(`${await evaluate('location.origin')}/`),
  )
  await check('shows storage usage', async () =>
    (await texts('.rs .rs-meta')).some((text) => / of .* used/.test(text)),
  )
  await screenshot('workers')
  await tap('.rs .button', 'Update')
  await check(
    'checks for a service worker update',
    async () =>
      !!(await waitFor(
        `${root}.querySelector('.rs .rs-notice')?.textContent === 'No new version.'`,
      )),
  )
  await tap('.rs .rs-danger', 'Unregister')
  await tap('.rs .rs-danger', 'Confirm?')
  await check(
    'unregisters a service worker',
    async () => !!(await waitFor(`!${root}.querySelector('.rs .rs-url')`)),
  )

  await tap('.rs .rs-danger', 'Clear site data')
  await tap('.rs .rs-danger', 'Clear all?')
  await check(
    'clears site data but keeps hinano settings',
    async () =>
      (await evaluate(`(async () =>
        document.cookie === '' &&
        sessionStorage.length === 0 &&
        Object.keys(localStorage).every((key) => key.startsWith('hinano:')) &&
        localStorage.getItem('hinano:plugin:resources:tab') !== null &&
        (await caches.keys()).length === 0 &&
        (await indexedDB.databases()).length === 0
      )()`)) === true,
  )
}

async function tapPage(page) {
  await page.tapPage('button', 'IndexedDB put')
  await page.waitFor(`new Promise((resolve) => setTimeout(() => resolve(true), 300))`)
}
