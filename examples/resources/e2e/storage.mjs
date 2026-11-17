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
  check(
    'local storage lists seeded keys',
    ['greeting', 'user', 'counter'].every((key) => initial.includes(key)),
    initial.join(','),
  )

  await tapPage('button', 'localStorage.setItem')
  check(
    'page setItem updates the list live',
    !!(await waitFor(
      `${root}.querySelector('.rs .grid') && [...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'counter' && tr.cells[1].textContent === '1')`,
    )),
  )

  await tapPage('button', 'localStorage.removeItem')
  check(
    'page removeItem updates the list live',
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
  check(
    'storage event from another context shows up',
    (await waitFor(
      `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'from-other-context')`,
    )) === true,
  )

  await tap('.rs .icon-button', 'Add item')
  await fill(page, '.rs-editor input[name=key]', 'e2e-key')
  await fill(page, '.rs-editor textarea', '{"nested":{"ok":true},"list":[1,2]}')
  await tap('.rs-editor button[type=submit]')
  check(
    'add item writes localStorage',
    (await evaluate(`localStorage.getItem('e2e-key')`)) === '{"nested":{"ok":true},"list":[1,2]}',
  )
  check(
    'added item appears once',
    (await keys(page)).filter((key) => key === 'e2e-key').length === 1,
  )
  check(
    'JSON value renders as a tree',
    !!(await waitFor(`${root}.querySelector('.rs-json .tree')`)),
  )
  await screenshot('storage-json')

  await tap('.rs .grid td', 'user')
  await fill(page, '.rs-editor textarea', 'plain text')
  await tap('.rs-editor button[type=submit]')
  check(
    'edit item updates localStorage',
    (await evaluate(`localStorage.getItem('user')`)) === 'plain text',
  )
  check('edited value shows in the list', (await valueOf(page, 'user')) === 'plain text')

  await fill(page, '.rs-editor input[name=key]', 'user-renamed')
  await tap('.rs-editor button[type=submit]')
  check(
    'rename moves the item',
    (await evaluate(
      `localStorage.getItem('user') === null && localStorage.getItem('user-renamed') === 'plain text'`,
    )) === true,
  )

  await tap('.rs-editor .rs-danger', 'Delete')
  await tap('.rs-editor .rs-danger', 'Tap to confirm')
  check(
    'delete removes the item',
    (await evaluate(`localStorage.getItem('user-renamed')`)) === null,
  )

  await tap('.rs .subtab', 'Session')
  await waitFor(
    `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'session-id')`,
  )
  await tapPage('button', 'sessionStorage.setItem')
  check(
    'session storage updates live',
    !!(await waitFor(
      `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'clicked-at')`,
    )),
  )
  await tap('.rs .rs-clear', 'Clear')
  await tap('.rs .rs-clear', 'Clear all?')
  check('clear empties session storage', (await evaluate(`sessionStorage.length`)) === 0)
  check(
    'cleared list is empty',
    !!(await waitFor(`${root}.querySelectorAll('.rs .grid tbody tr').length === 0`)),
  )

  await tap('.rs .subtab', 'Cookies')
  await waitFor(`${root}.querySelectorAll('.rs .grid tbody tr').length >= 2`)
  const cookies = await keys(page)
  check(
    'cookies list visible cookies',
    cookies.includes('theme') && cookies.includes('visits'),
    cookies.join(','),
  )
  check('cookies on other paths stay hidden', !cookies.includes('scoped'))

  await tap('.rs .icon-button', 'Add cookie')
  await fill(page, '.rs-editor input[name=key]', 'e2e-cookie')
  await fill(page, '.rs-editor textarea', 'a b')
  await tap('.rs-editor button[type=submit]')
  check(
    'add cookie sets document.cookie',
    (await evaluate(`document.cookie`)).includes('e2e-cookie=a%20b'),
  )

  await tap('.rs .grid td', 'theme')
  await tap('.rs-editor .rs-danger', 'Delete')
  await tap('.rs-editor .rs-danger', 'Tap to confirm')
  check('delete cookie removes it', !(await evaluate(`document.cookie`)).includes('theme='))

  await tapPage('button', 'document.cookie')
  check(
    'page cookie writes show up',
    !!(await waitFor(
      `[...${root}.querySelectorAll('.rs .grid tbody tr')].some((tr) => tr.cells[0].textContent === 'clicked')`,
      4000,
    )),
  )
  await tap('.rs .grid td', 'visits')
  await screenshot('cookies')
}
