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
    check(`lists ${name}`, names.includes(name), names.join(','))
  }
  check(
    'groups by origin',
    (await texts('.src-origin-name'))[0] === (await evaluate('location.origin')),
  )

  await open(page, 'big.js')
  const lines = await evaluate(`${root}.querySelectorAll('.src-file .hl-line').length`)
  check('virtualizes a 12 000 line file', lines > 10 && lines < 200, `${lines} line nodes`)
  check('highlights keywords', (await texts('.src-file .hl-keyword')).includes('function'))
  check('highlights comments', (await texts('.src-file .hl-comment'))[0] === '// line 1')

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
  check(
    'scrolls with touch',
    (await evaluate(`${root}.querySelector('.src-file .hl-scroll').scrollTop`)) > 0,
  )

  await tap('.src-file .src-file-name')
  await tap('.src-search input')
  await type('line11999(')
  const count = await waitFor(
    `${root}.querySelector('.src-count').textContent === '1/1' && 'found'`,
  )
  check('finds a match far down the file', count === 'found')
  const current = await waitFor(
    `(() => { const hit = ${root}.querySelector('.src-file .hl-current'); return hit && hit.closest('.hl-line').querySelector('.hl-gutter').textContent })()`,
  )
  check('scrolls to and marks the match', current === '12000', current)
  check(
    'line nodes stay bounded after jumping',
    (await evaluate(`${root}.querySelectorAll('.src-file .hl-line').length`)) < 200,
  )
  await screenshot('sources-search')

  await page.selectAll()
  await type('return value')
  await waitFor(`${root}.querySelector('.src-count').textContent === '1/10000+'`)
  await page.key('Enter')
  const afterEnter = await evaluate(`${root}.querySelector('.src-count').textContent`)
  check('Enter moves to the next match', afterEnter === '2/10000+', afterEnter)

  await back(page)
  await open(page, 'min.js')
  check(
    'pretty prints minified code automatically',
    (await evaluate(`${root}.querySelector('.src-pretty').getAttribute('aria-pressed')`)) ===
      'true',
  )
  check(
    'pretty code spans many lines',
    (await evaluate(`${root}.querySelector('.src-file .hl-inner').offsetHeight`)) > 18 * 1000,
  )
  await screenshot('sources-pretty')
  await tap('.src-pretty')
  await waitFor(`${root}.querySelector('.src-pretty').getAttribute('aria-pressed') === 'false'`)
  check('raw minified line is cut', !!(await waitFor(`${root}.querySelector('.src-file .hl-cut')`)))

  await back(page)
  await open(page, '<style> #1')
  check(
    'shows inline styles',
    (await texts('.src-file .hl-text')).join('\n').includes('rebeccapurple'),
  )
  check('highlights CSS properties', (await texts('.src-file .hl-prop')).includes('color'))

  await back(page)
  await page.tap('.src-item .src-item-name', 'missing.js')
  const missing = await waitFor(`${root}.querySelector('.src-file .empty')?.textContent`)
  check('explains files it cannot read', /HTTP 404/.test(missing || ''), missing)

  await back(page)
  await open(page, '(index)')
  check('shows the page HTML', (await texts('.src-file .hl-tag')).includes('<html'))
}
