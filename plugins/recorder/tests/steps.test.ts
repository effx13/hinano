import { describe, expect, it } from 'vitest'
import {
  appendNavigation,
  appendStep,
  cleanRecordings,
  formatSelectors,
  parseRecording,
  readSelectors,
  stepDetail,
} from '../src/steps'
import type { Step } from '../src/types'

const click = (selector: string): Step => ({ type: 'click', selectors: [[selector]] })
const change = (selector: string, value: string): Step => ({
  type: 'change',
  value,
  selectors: [[selector]],
})

describe('appendStep', () => {
  it('merges typing in one field', () => {
    let steps = appendStep([], change('#a', 'h'))
    steps = appendStep(steps, change('#a', 'hi'))
    expect(steps).toEqual([change('#a', 'hi')])
    steps = appendStep(steps, change('#b', 'x'))
    steps = appendStep(steps, change('#a', 'hi!'))
    expect(steps).toHaveLength(3)
  })

  it('keeps the first selectors when the same element is renamed while typing', () => {
    const steps = appendStep([change('#a', 'h')], change('#renamed', 'hi'), true)
    expect(steps).toEqual([change('#a', 'hi')])
  })

  it('merges scrolling, but not across another step', () => {
    let steps: Step[] = [{ type: 'scroll', x: 0, y: 10 }]
    steps = appendStep(steps, { type: 'scroll', x: 0, y: 90 })
    expect(steps).toHaveLength(1)
    expect(steps[0]!.y).toBe(90)
    steps = appendStep(appendStep(steps, click('#a')), { type: 'scroll', x: 0, y: 5 })
    expect(steps.map((step) => step.type)).toEqual(['scroll', 'click', 'scroll'])
  })

  it('never merges clicks, except into a double-click', () => {
    let steps = appendStep([click('#b'), click('#a')], click('#a'))
    expect(steps).toHaveLength(3)
    steps = appendStep(steps, { ...click('#a'), type: 'doubleClick' })
    expect(steps.map((step) => step.type)).toEqual(['click', 'doubleClick'])
  })
})

describe('appendNavigation', () => {
  it('notes the URL on the step that caused it', () => {
    const steps = appendNavigation([click('#a')], 'https://a.test/b', 'B', true)
    expect(steps).toHaveLength(1)
    expect(steps[0]!.assertedEvents).toEqual([
      { type: 'navigation', url: 'https://a.test/b', title: 'B' },
    ])
  })

  it('adds a navigate step otherwise', () => {
    expect(appendNavigation([click('#a')], 'https://a.test/', '', false)[1]).toMatchObject({
      type: 'navigate',
      url: 'https://a.test/',
    })
  })
})

describe('parseRecording', () => {
  it('reads a Chrome recording and keeps what it does not know', () => {
    const { title, steps } = parseRecording(
      JSON.stringify({
        title: 'Flow',
        steps: [
          { type: 'navigate', url: 'https://a.test/' },
          { type: 'click', selectors: ['#a', ['x-app', '#b']], target: 'main', button: 'primary' },
          { type: 'customStep', name: 'x', parameters: {} },
        ],
      }),
    )
    expect(title).toBe('Flow')
    expect(steps[1]!.selectors).toEqual([['#a'], ['x-app', '#b']])
    expect(steps[1]!.button).toBe('primary')
    expect(steps[2]!.name).toBe('x')
  })

  it('says what is wrong', () => {
    const steps = (list: unknown) => () => parseRecording(JSON.stringify({ steps: list }))
    expect(() => parseRecording('{')).toThrow('not JSON')
    expect(() => parseRecording('[]')).toThrow('not a recording')
    expect(steps(undefined)).toThrow('no list of steps')
    expect(steps([{ type: 'scroll' }, 1])).toThrow('Step 2: it has no type.')
    expect(steps([{ type: 'click' }])).toThrow('Step 1: it has no selectors.')
    expect(steps([{ type: 'change', selectors: ['#a'] }])).toThrow('it has no value.')
    expect(steps([{ type: 'scroll', x: '1);alert(1' }])).toThrow('bad x.')
    expect(steps(Array(501).fill({ type: 'scroll' }))).toThrow('up to 500')
    expect(steps([{ type: 'constructor' }])).not.toThrow()
  })

  it('drops the value of a masked step', () => {
    const { steps } = parseRecording(
      JSON.stringify({ steps: [{ ...change('#a', 'hunter2'), masked: true }] }),
    )
    expect(JSON.stringify(steps)).not.toContain('hunter2')
    expect(stepDetail(steps[0]!)).toBe('#a: ••••')
  })
})

it('leaves invalid saved recordings out', () => {
  const good = { id: 'a', title: 'A', created: 1, steps: [click('#a')] }
  expect(cleanRecordings([good, null, { id: 'b' }, { ...good, steps: [{}] }])).toEqual([good])
  expect(cleanRecordings('x')).toEqual([])
})

it('edits selectors as text', () => {
  const selectors = [['aria/Go[role="button"]'], ['x-app', '#b']]
  expect(formatSelectors(selectors)).toBe('aria/Go[role="button"]\nx-app >>>> #b')
  expect(readSelectors(` ${formatSelectors(selectors)}\n\n`)).toEqual(selectors)
})

it('imports steps in a form the Recorder accepts again', () => {
  const steps = [
    { type: 'scroll', x: 0, y: 1, selectors: [] },
    { type: 'click', selectors: ['#a'], timeout: 99_999 },
  ]
  const result = parseRecording(JSON.stringify({ title: 'x', steps }))
  expect(result.steps).toEqual([
    { type: 'scroll', x: 0, y: 1 },
    { type: 'click', selectors: [['#a']], timeout: 30_000 },
  ])
})
