const keys = (page) => page.texts('.rs .grid tbody tr td:first-child')

const valueOf = (page, key) =>
  page.evaluate(`(() => {
    const row = [...${page.root}.querySelectorAll('.rs .grid tbody tr')].find((tr) => tr.cells[0].textContent === ${JSON.stringify(key)})
    return row ? row.cells[1].textContent : null
  })()`)

async function fill(page, selector, value) {
  await page.tap(selector)
  await page.selectAll()
  await page.type(value)
}

/** Local/session storage CRUD with live updates, and the cookie editor. */
export async function testStorage(page) {
  const { evaluate, waitFor, tap, tapPage, check, screenshot, root } = page

  await page.showPanel('Resources')
  await tap('.rs .subtab', 'Local')
  await waitFor(`${root}.querySelectorAll('.rs .grid tbody tr').length >= 3`)
  const initial = await keys(page)
  await check(
    'local storage lists seeded keys',
    ['greeting', 'user', 'counter'].every((key) => initial.includes(key)),
    initial.join(','),
  )

  await tapPage('button', 'localStorage.setItem')
  await check(
    'page setItem updates the list live',
    async () =>
      !!(await waitFor(
        `${root}.querySelector('.rs .grid') && [...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'counter' && tr.cells[1].textContent === '1')`,
      )),
  )

  await tapPage('button', 'localStorage.removeItem')
  await check(
    'page removeItem updates the list live',
    async () =>
      !!(await waitFor(
        `![...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'greeting')`,
      )),
  )

  await evaluate(`new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.src = '/demo.css'
    frame.style.display = 'none'
    frame.onload = () => { frame.contentWindow.localStorage.setItem('from-other-context', 'yes'); resolve() }
    document.body.appendChild(frame)
  })`)
  await check(
    'storage event from another context shows up',
    async () =>
      (await waitFor(
        `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'from-other-context')`,
      )) === true,
  )

  await tap('.rs .icon-button', 'Add item')
  await fill(page, '.rs-editor input[name=key]', 'e2e-key')
  await fill(page, '.rs-editor textarea', '{"nested":{"ok":true},"list":[1,2]}')
  await tap('.rs-editor button[type=submit]')
  await check(
    'add item writes localStorage',
    async () =>
      (await evaluate(`localStorage.getItem('e2e-key')`)) === '{"nested":{"ok":true},"list":[1,2]}',
  )
  await check(
    'added item appears once',
    async () => (await keys(page)).filter((key) => key === 'e2e-key').length === 1,
  )
  await check(
    'JSON value renders as a tree',
    async () => !!(await waitFor(`${root}.querySelector('.rs-json .tree')`)),
  )
  await screenshot('storage-json')

  await tap('.rs .grid td', 'user')
  await fill(page, '.rs-editor textarea', 'plain text')
  await tap('.rs-editor button[type=submit]')
  await check(
    'edit item updates localStorage',
    async () => (await evaluate(`localStorage.getItem('user')`)) === 'plain text',
  )
  await check(
    'edited value shows in the list',
    async () => (await valueOf(page, 'user')) === 'plain text',
  )

  await fill(page, '.rs-editor input[name=key]', 'user-renamed')
  await tap('.rs-editor button[type=submit]')
  await check(
    'rename moves the item',
    async () =>
      (await evaluate(
        `localStorage.getItem('user') === null && localStorage.getItem('user-renamed') === 'plain text'`,
      )) === true,
  )

  await tap('.rs-editor .rs-danger', 'Delete')
  await tap('.rs-editor .rs-danger', 'Tap to confirm')
  await check(
    'delete removes the item',
    async () => (await evaluate(`localStorage.getItem('user-renamed')`)) === null,
  )

  await tap('.rs .subtab', 'Session')
  await waitFor(
    `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'session-id')`,
  )
  await tapPage('button', 'sessionStorage.setItem')
  await check(
    'session storage updates live',
    async () =>
      !!(await waitFor(
        `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'clicked-at')`,
      )),
  )
  await tap('.rs .rs-danger', 'Clear')
  await tap('.rs .rs-danger', 'Clear all?')
  await check(
    'clear empties session storage',
    async () => (await evaluate(`sessionStorage.length`)) === 0,
  )
  await check(
    'cleared list is empty',
    async () => !!(await waitFor(`${root}.querySelectorAll('.rs .grid tbody tr').length === 0`)),
  )

  await tap('.rs .subtab', 'Cookies')
  await waitFor(`${root}.querySelectorAll('.rs .grid tbody tr').length >= 2`)
  const cookies = await keys(page)
  await check(
    'cookies list visible cookies',
    cookies.includes('theme') && cookies.includes('visits'),
    cookies.join(','),
  )
  await check('cookies on other paths stay hidden', !cookies.includes('scoped'))

  await tap('.rs .icon-button', 'Add cookie')
  await fill(page, '.rs-editor input[name=key]', 'e2e-cookie')
  await fill(page, '.rs-editor textarea', '{"a": "b;c"}')
  await tap('.rs-editor button[type=submit]')
  await check('add cookie sets document.cookie', async () =>
    (await evaluate(`document.cookie`)).includes('e2e-cookie={"a": "b%3Bc"}'),
  )

  await check(
    'URL-encoded JSON renders as a tree',
    async () => !!(await waitFor(`${root}.querySelector('.rs-json .tree')`)),
  )

  await evaluate(`document.cookie = 'scoped-edit=1; path=/; max-age=5000; samesite=strict'`)
  await waitFor(
    `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'scoped-edit')`,
  )
  await tap('.rs .grid td', 'scoped-edit')
  await check(
    'the editor shows the cookie attributes',
    async () =>
      (await evaluate(
        `[...${root}.querySelectorAll('.rs-cookie-fields .rs-input')].map((input, index) => index === 2 ? Number(input.value) > 4000 : input.value).join()`,
      )) === '/,,true,strict',
    () =>
      evaluate(
        `[...${root}.querySelectorAll('.rs-cookie-fields .rs-input')].map((input) => input.value).join()`,
      ),
  )
  await fill(page, '.rs-editor textarea', '2')
  await tap('.rs-editor button[type=submit]')
  await check(
    'saving a cookie keeps its attributes',
    async () =>
      (await evaluate(
        `cookieStore.get('scoped-edit').then((c) => c.value === '2' && c.sameSite === 'strict' && c.expires > Date.now())`,
      )) === true,
  )

  await fill(page, '.rs .filter', 'e2e')
  await tap('.rs .rs-danger', 'Clear')
  await tap('.rs .rs-danger', 'Clear 1?')
  await check('Clear removes only what the filter shows', async () => {
    const left = await evaluate(`document.cookie`)
    return !left.includes('e2e-cookie') && left.includes('visits') && left.includes('theme')
  })
  await page.tap('.rs .filter')
  await page.selectAll()
  await page.key('Backspace', 'Backspace', 8)

  await tap('.rs .grid td', 'theme')
  await tap('.rs-editor .rs-danger', 'Delete')
  await tap('.rs-editor .rs-danger', 'Tap to confirm')
  await check(
    'delete cookie removes it',
    async () => !(await evaluate(`document.cookie`)).includes('theme='),
  )

  await tapPage('button', 'document.cookie')
  await check(
    'page cookie writes show up',
    async () =>
      !!(await waitFor(
        `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'clicked')`,
      )),
  )
  await tap('.rs .grid td', 'visits')
  await screenshot('cookies')
}
