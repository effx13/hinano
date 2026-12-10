import { selectorLabel } from './selectors'
import type { Recording, Selectors, Step } from './types'

export const MAX_STEPS = 500

const TITLES: Record<string, string> = {
  setViewport: 'Set viewport',
  navigate: 'Navigate',
  click: 'Click',
  doubleClick: 'Double-click',
  hover: 'Hover',
  change: 'Change',
  keyDown: 'Key down',
  keyUp: 'Key up',
  scroll: 'Scroll',
  waitForElement: 'Wait for element',
  waitForExpression: 'Wait for expression',
}

const sameTarget = (a: Step, b: Step) => JSON.stringify(a.selectors) === JSON.stringify(b.selectors)

/**
 * Adds a step to a list, merging it with the previous one where they are one action: typing in
 * one field, scrolling one element, resizing, and two clicks that were a double-click.
 *
 * @param steps - The steps so far. Not changed.
 * @param step - The new step.
 * @param same - Whether it acts on the same element as the last step. Compares selectors by
 * default.
 * @returns The new list.
 */
export function appendStep(
  steps: readonly Step[],
  step: Step,
  same = steps.length > 0 && sameTarget(steps[steps.length - 1]!, step),
): Step[] {
  const last = steps[steps.length - 1]
  if (step.type === 'doubleClick') {
    let end = steps.length
    while (end > steps.length - 2) {
      const item = steps[end - 1]
      if (item?.type !== 'click' || !sameTarget(item, step)) break
      end--
    }
    return [...steps.slice(0, end), step]
  }
  const merges = /^(change|scroll|setViewport)$/.test(step.type)
  if (last && merges && same && last.type === step.type) {
    return [...steps.slice(0, -1), { ...last, ...step, selectors: last.selectors }]
  }
  return [...steps, step]
}

/** Whether the last step is a click or a key, which can lead to another page. */
export const canNavigate = (steps: readonly Step[]): boolean =>
  /^(click|doubleClick|keyDown|keyUp)$/.test(steps[steps.length - 1]?.type ?? '')

/**
 * Records that the page moved to `url`: on the last step when that step caused it, and as a
 * `navigate` step otherwise.
 */
export function appendNavigation(
  steps: readonly Step[],
  url: string,
  title: string,
  caused: boolean,
): Step[] {
  const assertedEvents = [{ type: 'navigation', url, title }]
  const last = steps[steps.length - 1]
  if (caused && last) return [...steps.slice(0, -1), { ...last, assertedEvents }]
  return [...steps, { type: 'navigate', url, assertedEvents }]
}

/** The name of a step's action, such as "Click". */
export const stepTitle = (step: Step): string =>
  Object.prototype.hasOwnProperty.call(TITLES, step.type) ? TITLES[step.type]! : step.type

/** What a step acts on: an element, URL, key, value or position. */
export function stepDetail(step: Step): string {
  const target = selectorLabel(step.selectors)
  switch (step.type) {
    case 'navigate':
      return step.url ?? ''
    case 'setViewport':
      return `${step.width} × ${step.height}`
    case 'waitForExpression':
      return step.expression ?? ''
    case 'waitForElement':
      return step.visible === false ? `${target} to go away` : target
    case 'keyDown':
    case 'keyUp':
      return step.key ?? ''
    case 'scroll':
      return `${target ? `${target} ` : ''}${step.x ?? 0}, ${step.y ?? 0}`
    case 'change':
      return `${target}: ${step.masked ? '••••' : step.value}`
    default:
      return target
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function cleanSelectors(value: unknown): Selectors {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => (Array.isArray(item) ? item : [item]))
    .filter((path) => path.length && path.every((part) => typeof part === 'string' && part))
}

const TEXT_FIELDS: Record<string, string> = {
  navigate: 'url',
  change: 'value',
  keyDown: 'key',
  keyUp: 'key',
  waitForExpression: 'expression',
}

const MIN_TIMEOUT = 1
const MAX_TIMEOUT = 30_000

/** A step timeout in the range Chrome's Recorder accepts. */
export const cleanTimeout = (value: number): number =>
  Math.min(MAX_TIMEOUT, Math.max(MIN_TIMEOUT, Math.round(value)))

const NUMBERS = ['x', 'y', 'offsetX', 'offsetY', 'width', 'height', 'timeout', 'count', 'duration']

const NEEDS_ELEMENT = /^(click|doubleClick|hover|change|waitForElement)$/

function parseStep(item: unknown): Step {
  if (!isObject(item) || typeof item.type !== 'string') throw new Error('it has no type.')
  const step = { ...item } as Step
  for (const key of NUMBERS) {
    if (step[key] !== undefined && !Number.isFinite(step[key])) throw new Error(`bad ${key}.`)
  }
  if (step.timeout !== undefined) step.timeout = cleanTimeout(step.timeout)
  const field = Object.prototype.hasOwnProperty.call(TEXT_FIELDS, step.type)
    ? TEXT_FIELDS[step.type]
    : undefined
  if (field && typeof step[field] !== 'string') throw new Error(`it has no ${field}.`)
  const needsElement = NEEDS_ELEMENT.test(step.type)
  if (step.selectors !== undefined || needsElement) {
    step.selectors = cleanSelectors(step.selectors)
    if (needsElement && !step.selectors.length) throw new Error('it has no selectors.')
    if (!step.selectors.length) delete step.selectors
  }
  for (const key of ['attributes', 'properties']) {
    if (step[key] !== undefined && !isObject(step[key])) throw new Error(`bad ${key}.`)
  }
  if (step.assertedEvents !== undefined) {
    const events: unknown = step.assertedEvents
    step.assertedEvents = (Array.isArray(events) ? events : []).filter(
      (event) =>
        isObject(event) &&
        typeof event.type === 'string' &&
        (event.url === undefined || typeof event.url === 'string'),
    )
  }
  if (step.masked) step.value = ''
  return step
}

/**
 * Checks the steps of an imported or stored recording.
 *
 * @param value - Parsed JSON.
 * @returns The steps, with `selectors` normalized.
 * @throws An `Error` that names the first step that is not valid.
 */
export function parseSteps(value: unknown): Step[] {
  if (!Array.isArray(value)) throw new Error('The recording has no list of steps.')
  if (value.length > MAX_STEPS) throw new Error(`A recording can have up to ${MAX_STEPS} steps.`)
  return value.map((item, index) => {
    try {
      return parseStep(item)
    } catch (error) {
      throw new Error(`Step ${index + 1}: ${(error as Error).message}`)
    }
  })
}

/**
 * Reads a recording exported from Chrome's Recorder or from this panel.
 *
 * @param text - JSON text.
 * @returns Its title and steps.
 * @throws An `Error` with a message for the user when the text is not a recording.
 */
export function parseRecording(text: string): { title: string; steps: Step[] } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This is not JSON.')
  }
  if (!isObject(data)) throw new Error('This is not a recording.')
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 200) : ''
  return { title: title || 'Imported recording', steps: parseSteps(data.steps) }
}

/** Reads the saved recordings, leaving out any that are not valid. */
export function cleanRecordings(value: unknown): Recording[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    try {
      if (!isObject(item) || typeof item.id !== 'string') return []
      const title = typeof item.title === 'string' ? item.title : 'Recording'
      const created = Number(item.created) || 0
      return [{ id: item.id, title, created, steps: parseSteps(item.steps) }]
    } catch {
      return []
    }
  })
}

/** Selectors as text to edit: one per line, with shadow hosts joined by `>>>>`. */
export const formatSelectors = (selectors: Selectors = []): string =>
  selectors.map((path) => path.join(' >>>> ')).join('\n')

/** The reverse of {@link formatSelectors}. */
export const readSelectors = (text: string): Selectors =>
  text
    .split('\n')
    .map((line) =>
      line
        .split('>>>>')
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .filter((path) => path.length)
