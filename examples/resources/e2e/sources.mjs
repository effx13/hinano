const open = async (page, name) => {
  await page.tap('.src-item .src-item-name', name)
  await page.waitFor(`${page.root}.querySelector('.src-file .hl-line')`)
}

const back = (page) => page.tap('.src-file .icon-button', 'Back to files')

/** Sources: file list, a large file with highlighting and search, pretty print and inline blocks. */
export async function testSources(page) {
  const { evaluate, waitFor, tap, type, texts, check, screenshot, root, send } = page

  await page.showPanel('Sources')
  await waitFor(`${root}.querySelectorAll('.src-item').length > 5`)
  const names = await texts('.src-item .src-item-name')
  for (const name of [
    '(index)',
    'seed.js',
    'demo.css',
    'big.js',
    'min.js',
    '<script> #1',
    '<style> #1',
  ]) {
    await check(`lists ${name}`, names.includes(name), names.join(','))
  }
  await check(
    'groups by origin',
    async () => (await texts('.src-origin-name'))[0] === (await evaluate('location.origin')),
  )

  await open(page, 'big.js')
  const lines = await evaluate(`${root}.querySelectorAll('.src-file .hl-line').length`)
  await check('virtualizes a 12 000 line file', lines > 10 && lines < 200, `${lines} line nodes`)
  await check('highlights keywords', async () =>
    (await texts('.src-file .hl-keyword')).includes('function'),
  )
  await check(
    'highlights comments',
    async () => (await texts('.src-file .hl-comment'))[0] === '// line 1',
  )

  const box = await evaluate(
    `(() => { const r = ${root}.querySelector('.src-file .hl-scroll').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height - 20, r.y + 20] })()`,
  )
  await send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box[0], y: box[1] }],
  })
  for (let step = 1; step <= 8; step++) {
    const y = box[1] - ((box[1] - box[2]) * step) / 8
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box[0], y }] })
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await waitFor(`${root}.querySelector('.src-file .hl-scroll').scrollTop > 0`)
  await check(
    'scrolls with touch',
    async () => (await evaluate(`${root}.querySelector('.src-file .hl-scroll').scrollTop`)) > 0,
  )

  await tap('.src-file .src-file-name')
  await tap('.src-search input')
  await type('line11999(')
  const count = await waitFor(
    `${root}.querySelector('.src-count').textContent === '1/1' && 'found'`,
  )
  await check('finds a match far down the file', count === 'found')
  const current = await waitFor(
    `(() => { const hit = ${root}.querySelector('.src-file .hl-current'); return hit && hit.closest('.hl-line').querySelector('.hl-gutter').textContent })()`,
  )
  await check('scrolls to and marks the match', current === '12000', current)
  await check(
    'line nodes stay bounded after jumping',
    async () => (await evaluate(`${root}.querySelectorAll('.src-file .hl-line').length`)) < 200,
  )
  await screenshot('sources-search')

  await page.selectAll()
  await type(':42')
  await check(
    'goes to a line',
    async () =>
      (await evaluate(
        `${root}.querySelector('.src-file .hl-current')?.closest('.hl-line').querySelector('.hl-gutter').textContent`,
      )) === '42',
  )

  await page.selectAll()
  await type('return value')
  await waitFor(`${root}.querySelector('.src-count').textContent === '1/10000+'`)
  await page.key('Enter')
  const afterEnter = await evaluate(`${root}.querySelector('.src-count').textContent`)
  await check('Enter moves to the next match', afterEnter === '2/10000+', afterEnter)

  await back(page)
  await open(page, 'min.js')
  await check(
    'pretty prints minified code automatically',
    async () =>
      (await evaluate(`${root}.querySelector('.src-pretty').getAttribute('aria-pressed')`)) ===
      'true',
  )
  await check(
    'pretty code spans many lines',
    async () =>
      (await evaluate(`${root}.querySelector('.src-file .hl-inner').offsetHeight`)) > 18 * 1000,
  )
  await screenshot('sources-pretty')
  await tap('.src-pretty')
  await waitFor(`${root}.querySelector('.src-pretty').getAttribute('aria-pressed') === 'false'`)
  await check(
    'raw minified line is cut',
    async () => !!(await waitFor(`${root}.querySelector('.src-file .hl-cut')`)),
  )

  await back(page)
  await open(page, '<style> #1')
  await check('shows inline styles', async () =>
    (await texts('.src-file .hl-text')).join('\n').includes('rebeccapurple'),
  )
  await check('highlights CSS properties', async () =>
    (await texts('.src-file .hl-prop')).includes('color'),
  )

  await back(page)
  await page.tap('.src-item .src-item-name', 'missing.js')
  const missing = await waitFor(`${root}.querySelector('.src-file .empty')?.textContent`)
  await check('explains files it cannot read', /HTTP 404/.test(missing || ''), missing)

  await back(page)
  await open(page, '(index)')
  await check('shows the page HTML', async () =>
    (await texts('.src-file .hl-tag')).includes('<html'),
  )
}
