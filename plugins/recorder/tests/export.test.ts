import { describe, expect, it } from 'vitest'
import { fileName, quote, toJson, toPlaywright, toPuppeteer } from '../src/export'
import { parseRecording } from '../src/steps'
import type { Recording, Step } from '../src/types'

const recording = (steps: Step[], title = 'My flow'): Recording => ({
  id: 'x',
  title,
  created: 0,
  steps,
})

const isModule = (code: string) =>
  // Compiles the code without its import, so a broken literal is a syntax error.
  new Function(`return async () => {${code.replace(/^import .*$/m, '')}}`)

describe('quote', () => {
  it.each([
    `it's`,
    `a "b"`,
    'back\\slash',
    '\\"',
    "\\'",
    'line\nbreak\r\u2028\u2029',
    '${x} `y`',
    '</script>',
  ])('round-trips %j', (text) => {
    expect(new Function(`return ${quote(text)}`)()).toBe(text)
    expect(quote(text)).not.toMatch(/[\n\r\u2028\u2029]/)
  })
})

const steps: Step[] = [
  { type: 'setViewport', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
  { type: 'navigate', url: "https://a.test/?q='" },
  { type: 'click', selectors: [['aria/It\'s "on"[role="button"]'], ['#a']] },
  { type: 'click', selectors: [['x-app', 'text/Go']] },
  { type: 'change', value: "O'Neil\n", selectors: [['#name']] },
  { type: 'change', value: '', masked: true, selectors: [['#pw']] },
  { type: 'change', value: 'kr', control: 'select', selectors: [['#country']] },
  { type: 'keyDown', key: 'Enter' },
  {
    type: 'keyUp',
    key: 'Enter',
    assertedEvents: [{ type: 'navigation', url: 'https://a.test/b' }],
  },
  { type: 'scroll', x: 0, y: 120 },
  { type: 'scroll', x: 0, y: 12, selectors: [['#box']] },
  { type: 'waitForElement', selectors: [['.item']] },
  { type: 'evil\nalert(1)' },
]

describe('toPlaywright', () => {
  const code = toPlaywright(recording(steps, "a 'b'"))

  it('is valid code', () => {
    expect(() => isModule(code)).not.toThrow()
  })

  it('maps the steps', () => {
    expect(code).toContain(`test('a \\'b\\'', async`)
    expect(code).toContain(`page.goto('https://a.test/?q=\\'')`)
    expect(code).toContain(`page.getByRole('button', { name: 'It\\'s "on"', exact: true }).click()`)
    expect(code).toContain(`page.locator('css=x-app').getByText('Go').click()`)
    expect(code).toContain(`page.locator('css=#name').fill('O\\'Neil\\n')`)
    expect(code).toContain(`page.locator('css=#pw').fill(process.env.RECORDER_SECRET_1 ?? '')`)
    expect(code).toContain(`page.locator('css=#country').selectOption('kr')`)
    expect(code).toContain(
      `page.keyboard.press('Enter')\n  await page.waitForURL('https://a.test/b')`,
    )
    expect(code).toContain(`page.evaluate(() => window.scrollTo(0, 120))`)
    expect(code).toContain(
      `page.locator('css=#box').evaluate((element) => element.scrollTo(0, 12))`,
    )
    expect(code).toContain(`expect(page.locator('css=.item').first()).toBeVisible()`)
    expect(code).toContain(`// Unsupported step: "evil\\nalert(1)"`)
  })
})

describe('toPuppeteer', () => {
  const code = toPuppeteer(recording(steps))

  it('is valid code', () => {
    expect(() => isModule(code)).not.toThrow()
  })

  it('races the selectors and waits for navigations', () => {
    expect(code).toContain(`await Locator.race([`)
    expect(code).toContain(`page.locator('x-app >>>> ::-p-text(Go)')`)
    expect(code).toContain(`page.waitForNavigation(),\n    page.keyboard.press('Enter'),`)
    expect(code).toContain(quote(`::-p-aria(It\\'s \\"on\\"[role=\\"button\\"])`).slice(1, -1))
  })
})

describe('imported steps', () => {
  const list: Step[] = [
    { type: 'click', selectors: [['#a']], button: 'secondary', duration: 500, timeout: 9000 },
    { type: 'waitForElement', selectors: [['#b']], count: 3, operator: '>=', timeout: 900 },
    { type: 'waitForElement', selectors: [['#c']], visible: false },
    { type: 'waitForElement', selectors: [['#d']], attributes: { lang: 'en' } },
    { type: 'waitForExpression', expression: 'x === 1' },
    {
      type: 'click',
      selectors: [['#e']],
      assertedEvents: [{ type: 'navigation', url: 'https://a.test/?pw=***&n=1' }],
    },
  ]

  it('keeps buttons, timeouts and conditions for Playwright', () => {
    const code = toPlaywright(recording(list))
    expect(() => isModule(code)).not.toThrow()
    expect(code).toContain(`click({ button: 'right', delay: 500, timeout: 9000 })`)
    expect(code).toContain(`.count(), { timeout: 900 }).toBeGreaterThanOrEqual(3)`)
    expect(code).toContain(`expect(page.locator('css=#c')).toHaveCount(0)`)
    expect(code).toContain(`toHaveAttribute('lang', 'en')`)
    expect(code).toContain(`waitForFunction('x === 1')`)
    const pattern = /RegExp[(]('.+')[)]/.exec(code)![1]!
    const matcher = new RegExp(new Function(`return ${pattern}`)() as string)
    expect(matcher.test('https://a.test/?pw=hunter2&n=1')).toBe(true)
    expect(matcher.test('https://aXtest/?pw=hunter2&n=1')).toBe(false)
  })

  it('keeps buttons, timeouts and conditions for Puppeteer', () => {
    const code = toPuppeteer(recording(list))
    expect(() => isModule(code)).not.toThrow()
    expect(code).toContain(`.setTimeout(9000).click({ button: 'right', delay: 500 })`)
    expect(code).toContain(`if (found.length >= 3) break`)
    expect(code).toContain(`if (!(found.length >= 1)) break`)
  })
})

it('exports JSON that imports again', () => {
  const list = steps.slice(0, -1)
  const result = parseRecording(toJson(recording(list)))
  expect(result).toEqual({ title: 'My flow', steps: list })
})

it('names files', () => {
  expect(fileName(recording([], 'Log in & pay'), 'playwright')).toBe('log-in-pay.spec.ts')
  expect(fileName(recording([], '로그인'), 'json')).toBe('recording.json')
})
