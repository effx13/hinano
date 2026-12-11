import { parseAria } from './selectors'
import type { Recording, Selectors, Step } from './types'

/** A format a recording can be exported to. */
export type Format = 'json' | 'playwright' | 'puppeteer'

/**
 * A JavaScript string literal in single quotes. Safe for any text, including quotes, line
 * breaks and backslashes.
 */
export function quote(value: string): string {
  const body = JSON.stringify(value)
    .slice(1, -1)
    .replace(/\\"/g, '"')
    .replace(/'/g, "\\'")
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  return `'${body}'`
}

/** The recording as JSON for Chrome's Recorder and `@puppeteer/replay`. */
export function toJson(recording: Recording): string {
  return `${JSON.stringify({ title: recording.title, steps: recording.steps }, null, 2)}\n`
}

const number = (value: unknown, fallback = 0): number => {
  const result = Number(value)
  return Number.isFinite(result) ? result : fallback
}

const isSecretStep = (step: Step) => step.type === 'change' && !!step.masked

interface Printer {
  /** Code for one step, without `await` or a line break. */
  print(step: Step, value: string): string[]
  /** Lines to add after a step that led to `url`. */
  wrap(lines: string[], url: string): string[]
}

const UNITS = /^(keyDown|keyUp)$/

function body(steps: readonly Step[], printer: Printer): string[] {
  const lines: string[] = []
  let secret = 0
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]!
    const next = steps[index + 1]
    const value = isSecretStep(step)
      ? `process.env.RECORDER_SECRET_${++secret} ?? ''`
      : quote(String(step.value ?? ''))
    let printed: string[]
    let events = step.assertedEvents
    if (step.type === 'keyDown' && next?.type === 'keyUp' && next.key === step.key) {
      printed = [`await page.keyboard.press(${quote(String(step.key))})`]
      events ??= next.assertedEvents
      index++
    } else if (UNITS.test(step.type)) {
      const action = step.type === 'keyDown' ? 'down' : 'up'
      printed = [`await page.keyboard.${action}(${quote(String(step.key))})`]
    } else {
      printed = printer.print(step, value)
    }
    const url = events?.find((event) => event.type === 'navigation')?.url
    lines.push(...(url && step.type !== 'navigate' ? printer.wrap(printed, url) : printed))
  }
  return lines
}

const unsupported = (step: Step) => [`// Unsupported step: ${JSON.stringify(step.type)}`]

const indent = (lines: readonly string[]) => lines.map((line) => `  ${line}`)

function playwrightLocator(selectors: Selectors | undefined): string {
  const path = selectors?.[0] ?? []
  return path.reduce((scope, part) => {
    if (part.startsWith('aria/')) {
      const { name, role } = parseAria(part)
      return role
        ? `${scope}.getByRole(${quote(role)}, { name: ${quote(name)}, exact: true })`
        : `${scope}.getByLabel(${quote(name)}, { exact: true })`
    }
    if (part.startsWith('text/')) return `${scope}.getByText(${quote(part.slice(5))})`
    if (part.startsWith('xpath/')) return `${scope}.locator(${quote(`xpath=${part.slice(6)}`)})`
    return `${scope}.locator(${quote(`css=${part.replace(/^pierce\//, '')}`)})`
  }, 'page')
}

const scrollTo = (step: Step) => `scrollTo(${number(step.x)}, ${number(step.y)})`

// Playwright reads a URL as a pattern, and `***` stands for a secret that was not recorded.
function playwrightUrl(url: string): string {
  if (!/[*{}[\]\\]/.test(url)) return quote(url)
  const source = url
    .split('***')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
    .join('.*')
  return `new RegExp(${quote(`^${source}$`)})`
}

function object(fields: Record<string, unknown>): string {
  const list = Object.entries(fields).filter(([, value]) => value !== undefined)
  if (!list.length) return ''
  return `{ ${list.map(([key, value]) => `${key}: ${String(value)}`).join(', ')} }`
}

const BUTTONS: Record<string, string> = {
  secondary: 'right',
  auxiliary: 'middle',
  back: 'back',
  forward: 'forward',
}

function pressOptions(step: Step): Record<string, unknown> {
  const button = BUTTONS[String(step.button)]
  return { button: button && quote(button), delay: step.duration }
}

const literal = (value: unknown) =>
  typeof value === 'string' ? quote(value) : JSON.stringify(value ?? null)

const isWaitForOne = ({ count = 1, operator = '>=' }: Step) => count === 1 && operator === '>='

function playwrightWait(step: Step, locator: string, options: string): string[] {
  const { count = 1, operator = '>=', visible = true, attributes = {}, properties = {} } = step
  const first = `expect(${locator}.first())`
  const extra = options && `, ${options}`
  const checks = [
    ...Object.entries(attributes).map(
      ([name, value]) => `await ${first}.toHaveAttribute(${quote(name)}, ${literal(value)})`,
    ),
    ...Object.entries(properties).map(
      ([name, value]) => `await ${first}.toHaveJSProperty(${quote(name)}, ${literal(value)})`,
    ),
  ]
  if (!visible) {
    if (checks.length || !isWaitForOne(step)) return unsupported(step)
    return [`await expect(${locator}).toHaveCount(0${extra})`]
  }
  if (isWaitForOne(step)) return [`await ${first}.toBeVisible(${options})`, ...checks]
  if (operator === '==')
    return [`await expect(${locator}).toHaveCount(${count}${extra})`, ...checks]
  const matcher = operator === '<=' ? 'toBeLessThanOrEqual' : 'toBeGreaterThanOrEqual'
  return [`await expect.poll(() => ${locator}.count()${extra}).${matcher}(${count})`, ...checks]
}

const playwright: Printer = {
  wrap: (lines, url) => [...lines, `await page.waitForURL(${playwrightUrl(url)})`],
  print(step, value) {
    const locator = playwrightLocator(step.selectors)
    const options = object({ timeout: step.timeout })
    const extra = options && `, ${options}`
    const press = object({ ...pressOptions(step), timeout: step.timeout })
    switch (step.type) {
      case 'setViewport':
        return [
          `await page.setViewportSize({ width: ${number(step.width, 390)}, height: ${number(step.height, 844)} })`,
        ]
      case 'navigate':
        return [`await page.goto(${quote(String(step.url))})`]
      case 'click':
        return [`await ${locator}.click(${press})`]
      case 'doubleClick':
        return [`await ${locator}.dblclick(${press})`]
      case 'hover':
        return [`await ${locator}.hover(${options})`]
      case 'change': {
        const action = step.control === 'select' ? 'selectOption' : 'fill'
        return [`await ${locator}.${action}(${value}${extra})`]
      }
      case 'scroll':
        return [
          step.selectors?.length
            ? `await ${locator}.evaluate((element) => element.${scrollTo(step)})`
            : `await page.evaluate(() => window.${scrollTo(step)})`,
        ]
      case 'waitForElement':
        return playwrightWait(step, locator, options)
      case 'waitForExpression': {
        const last = options && `, undefined, ${options}`
        return [`await page.waitForFunction(${quote(step.expression ?? '')}${last})`]
      }
      default:
        return unsupported(step)
    }
  },
}

/** The recording as a Playwright test. */
export function toPlaywright(recording: Recording): string {
  return [
    `import { expect, test } from '@playwright/test'`,
    '',
    `test(${quote(recording.title)}, async ({ page }) => {`,
    ...indent(body(recording.steps, playwright)),
    '})',
    '',
  ].join('\n')
}

const escapeP = (text: string) => text.replace(/['"()\\]/g, '\\$&')

function puppeteerSelector(path: readonly string[]): string {
  return path
    .map((part) => {
      if (part.startsWith('aria/')) return `::-p-aria(${escapeP(part.slice(5))})`
      if (part.startsWith('text/')) return `::-p-text(${escapeP(part.slice(5))})`
      if (part.startsWith('xpath/')) return `::-p-xpath(${escapeP(part.slice(6))})`
      if (part.startsWith('pierce/')) return `:scope >>> ${part.slice(7)}`
      return part
    })
    .join(' >>>> ')
}

function puppeteerLocator({ selectors = [], timeout }: Step): string {
  const wait = timeout === undefined ? '' : `.setTimeout(${timeout})`
  const all = selectors.map((path) => `page.locator(${quote(puppeteerSelector(path))})`)
  if (all.length < 2) return (all[0] ?? `page.locator('')`) + wait
  return `Locator.race([\n${all.map((item) => `    ${item},`).join('\n')}\n  ])${wait}`
}

function puppeteerWait(step: Step, locator: string): string[] {
  const { selectors = [], count = 1, operator = '>=', visible = true, timeout = 5000 } = step
  if (step.attributes || step.properties) return unsupported(step)
  if (visible && isWaitForOne(step)) return [`await ${locator}.wait()`]
  const path = selectors.find((item) => !/^(aria|text)\//.test(item[item.length - 1]!))
  const selector = quote(puppeteerSelector(path ?? selectors[0] ?? []))
  const sign = operator === '==' ? '===' : operator === '<=' ? '<=' : '>='
  const met = `found.length ${sign} ${count}`
  return [
    `for (let left = ${Math.ceil(timeout / 100)}; ; left--) {`,
    `  const found = await page.$$(${selector})`,
    `  if (${visible ? met : `!(${met})`}) break`,
    `  if (left <= 0) throw new Error('Timed out waiting for ' + ${selector})`,
    '  await new Promise((resolve) => setTimeout(resolve, 100))',
    '}',
  ]
}

const puppeteer: Printer = {
  wrap: (lines) =>
    lines.length > 1
      ? lines
      : [
          'await Promise.all([',
          '  page.waitForNavigation(),',
          ...lines.map((line) => `  ${line.replace(/^await /, '').replace(/\n/g, '\n  ')},`),
          '])',
        ],
  print(step, value) {
    const locator = puppeteerLocator(step)
    const options = object({ timeout: step.timeout })
    switch (step.type) {
      case 'setViewport':
        return [
          `await page.setViewport({ width: ${number(step.width, 390)}, height: ${number(step.height, 844)}, deviceScaleFactor: ${number(step.deviceScaleFactor, 1)}, isMobile: ${!!step.isMobile}, hasTouch: ${!!step.hasTouch}, isLandscape: ${!!step.isLandscape} })`,
        ]
      case 'navigate':
        return [`await page.goto(${quote(String(step.url))})`]
      case 'click':
        return [`await ${locator}.click(${object(pressOptions(step))})`]
      case 'doubleClick':
        return [`await ${locator}.click(${object({ count: 2, ...pressOptions(step) })})`]
      case 'hover':
        return [`await ${locator}.hover()`]
      case 'change':
        return [`await ${locator}.fill(${value})`]
      case 'scroll':
        return [
          step.selectors?.length
            ? `await ${locator}.scroll({ scrollLeft: ${number(step.x)}, scrollTop: ${number(step.y)} })`
            : `await page.evaluate(() => window.${scrollTo(step)})`,
        ]
      case 'waitForElement':
        return puppeteerWait(step, locator)
      case 'waitForExpression':
        return [
          `await page.waitForFunction(${quote(step.expression ?? '')}${options && `, ${options}`})`,
        ]
      default:
        return unsupported(step)
    }
  },
}

/** The recording as a Puppeteer script. */
export function toPuppeteer(recording: Recording): string {
  return [
    `import puppeteer, { Locator } from 'puppeteer'`,
    '',
    'const browser = await puppeteer.launch()',
    'try {',
    ...indent(['const page = await browser.newPage()', ...body(recording.steps, puppeteer)]),
    '} finally {',
    '  await browser.close()',
    '}',
    '',
  ].join('\n')
}

/** The recording in the given format. */
export const exportRecording = (recording: Recording, format: Format): string =>
  format === 'json'
    ? toJson(recording)
    : format === 'playwright'
      ? toPlaywright(recording)
      : toPuppeteer(recording)

const EXTENSIONS: Record<Format, string> = {
  json: '.json',
  playwright: '.spec.ts',
  puppeteer: '.mjs',
}

/** A file name for an exported recording. */
export const fileName = (recording: Recording, format: Format): string => {
  const slug = recording.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${slug || 'recording'}${EXTENSIONS[format]}`
}
