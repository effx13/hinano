/** Info panel: renders page and device details, copies them and reloads the page. */
export async function testInfo(page) {
  const { evaluate, waitFor, tap, check, screenshot, root } = page

  await page.showPanel('Info')
  const rendered = await waitFor(`${root}.querySelectorAll('.info-row').length > 10`)
  check('info renders rows', !!rendered)

  const values = await evaluate(
    `Object.fromEntries([...${root}.querySelectorAll('.info-row')].map((row) => [row.querySelector('dt').textContent, row.querySelector('dd').textContent]))`,
  )
  check('info shows URL', values.URL === (await evaluate('location.href')), values.URL)
  check('info shows viewport', values.Viewport === '390 × 844', values.Viewport)
  check('info shows DPR', values['Device pixel ratio'] === '2', values['Device pixel ratio'])
  check('info shows touch points', values['Touch points'] === '5', values['Touch points'])
  check('info shows hinano version', /\d/.test(values.Version ?? ''), values.Version)
  check(
    'info shows timing phases',
    (await evaluate(`${root}.querySelectorAll('.info-phase').length`)) > 2,
  )

  await tap('.info .icon-button', 'Copy all')
  const copied = await waitFor(`${root}.querySelector('.info-status').textContent`)
  check('copy all reports status', copied === 'Copied' || copied === 'Copy failed', copied)

  await screenshot('info')

  await evaluate(`window.__beforeReload = true`)
  await tap('.info-reload')
  const reloaded = await waitFor(
    `!window.__beforeReload && !!document.querySelector('hinano-devtools')`,
    8000,
  )
  check('reload page action reloads', !!reloaded)
}
