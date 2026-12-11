import { isOwn, pageElements, resolve, resolveAll, selectorLabel } from './selectors'
import type { Step } from './types'

const TIMEOUT_MS = 5000
const POLL_MS = 100
const FALLBACK_MS = 1000
const NAVIGATION_MS = 10_000

const KEY_CODES: Record<string, number> = {
  Tab: 9,
  Enter: 13,
  Shift: 16,
  Escape: 27,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
}

const FOCUSABLE =
  'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]:not([contenteditable="false"])'

/** Thrown when a replay is stopped. */
export class Stopped extends Error {}

/** How to replay a recording. */
export interface ReplayOptions {
  /** Index of the first step to run. */
  from?: number
  /** Pause before each step, in milliseconds. */
  delay: number
  /** Values for masked steps, by step index. A masked step without one is skipped. */
  secrets?: Record<number, string>
  signal: AbortSignal
  /** Whether the replay can continue after the page loads again. */
  survivesLoad: boolean
  /** Called when a step starts. */
  onStep(index: number): void
  /** Called when a step was carried out; from now on a page load continues with the next one. */
  onDone(index: number): void
  /** Called instead when a step was left out. */
  onSkip(index: number): void
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done, fail) => {
    if (signal.aborted) {
      fail(new Stopped())
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      done()
    }, ms)
    const stop = () => {
      clearTimeout(timer)
      fail(new Stopped())
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}

async function until(test: () => boolean, ms: number, signal: AbortSignal): Promise<boolean> {
  const end = Date.now() + ms
  while (!test()) {
    if (Date.now() >= end) return false
    await sleep(POLL_MS, signal)
  }
  return true
}

function isVisible(element: Element): boolean {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  return style?.visibility !== 'hidden' && element.getClientRects().length > 0
}

const isDisabled = (element: Element) => element.matches(':disabled')

/** Sets a form field's value past the setters React and Vue put on the element itself. */
export function setValue(element: Element, value: string): void {
  let proto: object | null = Object.getPrototypeOf(element)
  while (proto) {
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (setter) {
      setter.call(element, value)
      return
    }
    proto = Object.getPrototypeOf(proto)
  }
}

type Page = Window & typeof globalThis

function fire(
  win: Page,
  target: Element,
  kind: 'PointerEvent' | 'MouseEvent' | 'KeyboardEvent' | 'InputEvent' | 'Event',
  type: string,
  init: Record<string, unknown> = {},
): boolean {
  const Type = win[kind] ?? win.Event
  return target.dispatchEvent(
    new (Type as typeof Event)(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: win,
      ...init,
    } as EventInit),
  )
}

function fireTouch(win: Page, target: Element, type: string, x: number, y: number): boolean {
  try {
    const touch = new win.Touch({ identifier: 1, target, clientX: x, clientY: y })
    const touches = type === 'touchend' ? [] : [touch]
    return target.dispatchEvent(
      new win.TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        touches,
        targetTouches: touches,
        changedTouches: [touch],
      }),
    )
  } catch {
    return true
  }
}

function focusFrom(element: Element): void {
  const doc = element.ownerDocument
  const label = element.closest('label')
  const focusable = element.closest<HTMLElement>(FOCUSABLE)
  if (focusable) focusable.focus({ preventScroll: true })
  else if (!label) (doc.activeElement as HTMLElement | null)?.blur?.()
}

/**
 * Clicks an element the way a tap or a mouse does, with pointer, touch and mouse events.
 *
 * @param win - Page window.
 * @param element - Element to click.
 * @param options - Offset from the element's corner, whether it is a tap, the click count,
 * and whether it is a secondary click, which opens the context menu.
 */
export function clickElement(
  win: Page,
  element: Element,
  options: {
    offsetX?: number
    offsetY?: number
    touch?: boolean
    count?: number
    secondary?: boolean
  } = {},
): void {
  const rect = element.getBoundingClientRect()
  const { offsetX = -1, offsetY = -1, touch = false, count = 1, secondary = false } = options
  const inside = offsetX >= 0 && offsetY >= 0 && offsetX <= rect.width && offsetY <= rect.height
  const clientX = rect.left + (inside ? offsetX : rect.width / 2)
  const clientY = rect.top + (inside ? offsetY : rect.height / 2)
  const root = element.getRootNode() as Document | ShadowRoot
  const hit = root.elementFromPoint?.(clientX, clientY)
  const target = hit && element.contains(hit) ? hit : element

  if (secondary) {
    const at = { clientX, clientY, button: 2 }
    const pointer = { ...at, pointerId: 1, isPrimary: true, pointerType: 'mouse' }
    fire(win, target, 'PointerEvent', 'pointerdown', { ...pointer, buttons: 2 })
    fire(win, target, 'MouseEvent', 'mousedown', { ...at, detail: 1, buttons: 2 })
    fire(win, target, 'PointerEvent', 'contextmenu', pointer)
    fire(win, target, 'PointerEvent', 'pointerup', pointer)
    fire(win, target, 'MouseEvent', 'mouseup', { ...at, detail: 1 })
    fire(win, target, 'PointerEvent', 'auxclick', { ...pointer, detail: 1 })
    return
  }

  const at = { clientX, clientY, button: 0 }
  const pointer = { ...at, pointerId: 1, isPrimary: true, pointerType: touch ? 'touch' : 'mouse' }
  for (let index = 1; index <= count; index++) {
    const mouse = { ...at, detail: index }
    fire(win, target, 'PointerEvent', 'pointerover', pointer)
    fire(win, target, 'MouseEvent', 'mouseover', at)
    const down = fire(win, target, 'PointerEvent', 'pointerdown', { ...pointer, buttons: 1 })
    let tapped = true
    if (touch) tapped = fireTouch(win, target, 'touchstart', clientX, clientY)
    const press = () => {
      if (down && !fire(win, target, 'MouseEvent', 'mousedown', { ...mouse, buttons: 1 })) return
      focusFrom(target)
    }
    if (!touch) press()
    fire(win, target, 'PointerEvent', 'pointerup', pointer)
    if (touch) {
      tapped = fireTouch(win, target, 'touchend', clientX, clientY) && tapped
      if (!tapped) continue
      press()
    }
    if (down) fire(win, target, 'MouseEvent', 'mouseup', mouse)
    fire(win, target, 'PointerEvent', 'click', { ...pointer, detail: index })
  }
  if (count === 2) fire(win, target, 'MouseEvent', 'dblclick', { ...at, detail: 2 })
}

/**
 * Enters a value into a field, select or editable element, with the events frameworks listen for.
 *
 * @throws An `Error` with a message for the user when the element cannot take the value.
 */
export function changeElement(win: Page, element: HTMLElement, value: string): void {
  if (isDisabled(element)) throw new Error('The field is disabled.')
  element.focus({ preventScroll: true })
  if (element.isContentEditable) {
    const doc = element.ownerDocument
    const selection = win.getSelection()
    selection?.selectAllChildren(element)
    if (!doc.execCommand?.('insertText', false, value)) {
      element.textContent = value
      fire(win, element, 'InputEvent', 'input', { inputType: 'insertText', data: value })
    }
    return
  }
  const field = element as HTMLInputElement
  if (!/^(input|select|textarea)$/.test(element.localName)) {
    throw new Error('The element is not a field.')
  }
  if (field.type === 'file') throw new Error('Files cannot be chosen by a replay.')
  if (element.localName === 'select') {
    const options = Array.from((element as HTMLSelectElement).options)
    if (!options.some((option) => option.value === value)) {
      throw new Error(`The list has no option "${value}".`)
    }
  }
  setValue(element, value)
  fire(win, element, 'InputEvent', 'input', {
    cancelable: false,
    inputType: 'insertReplacementText',
    data: value,
  })
  fire(win, element, 'Event', 'change', { cancelable: false, composed: false })
}

function activeElement(doc: Document): Element | null {
  let active = doc.activeElement
  if (isOwn(active)) return null
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active
}

function moveFocus(doc: Document, from: Element, back: boolean): void {
  const stops = pageElements(doc).filter(
    (item) =>
      item.matches(FOCUSABLE) &&
      (item as HTMLElement).tabIndex >= 0 &&
      !isDisabled(item) &&
      isVisible(item),
  )
  const index = stops.indexOf(from)
  const next = stops[back ? (index < 0 ? stops.length : index) - 1 : index + 1]
  if (next) (next as HTMLElement).focus()
  else (from as HTMLElement).blur?.()
}

/** Presses a key, with what it does by default for Enter and Tab. */
function keyDown(win: Page, target: HTMLElement, key: string, shiftKey: boolean): void {
  const init = { key, code: key, keyCode: KEY_CODES[key] ?? 0, shiftKey }
  if (!fire(win, target, 'KeyboardEvent', 'keydown', init)) return
  if (key === 'Tab') {
    moveFocus(win.document, target, shiftKey)
    return
  }
  if (key !== 'Enter' || !fire(win, target, 'KeyboardEvent', 'keypress', init)) return
  if (target.matches('a[href],button,summary')) {
    target.click()
    return
  }
  const { form } = target as HTMLInputElement
  if (target.localName !== 'input' || !form) return
  const submit = Array.from(form.elements).find(
    (item) => (item as HTMLButtonElement).type === 'submit',
  ) as HTMLElement | undefined
  if (submit) submit.click()
  else if (form.requestSubmit) form.requestSubmit()
  else if (fire(win, form, 'Event', 'submit')) form.submit()
}

const compare = (found: number, operator: string, count: number) =>
  operator === '==' ? found === count : operator === '<=' ? found <= count : found >= count

function matchesAll(expected: unknown, found: unknown): boolean {
  if (Object.is(expected, found)) return true
  if (typeof expected !== 'object' || !expected || typeof found !== 'object' || !found) return false
  return Object.entries(expected).every(([key, value]) =>
    matchesAll(value, (found as Record<string, unknown>)[key]),
  )
}

function meets(doc: Document, step: Step): boolean {
  const { selectors = [], count = 1, operator = '>=', visible = true } = step
  const found = resolveAll(doc, selectors)
  const all =
    compare(found.length, operator, count) &&
    found.every(
      (element) =>
        Object.entries(step.attributes ?? {}).every(
          ([name, value]) => element.getAttribute(name) === value,
        ) && matchesAll(step.properties ?? {}, element),
    )
  return all === visible
}

/**
 * Runs the steps of a recording on the page, one after another. Clicks and keys are events made
 * by script, which browsers do not treat as the user's own.
 *
 * @param win - Page window.
 * @param steps - Steps to run.
 * @param options - See {@link ReplayOptions}.
 * @throws {@link Stopped} when `signal` aborts, or an `Error` whose message says why the step
 * last passed to `onStep` failed.
 */
export async function replay(
  win: Page,
  steps: readonly Step[],
  options: ReplayOptions,
): Promise<void> {
  const { signal, secrets = {}, from = 0 } = options
  const doc = win.document
  let lastTarget: Element | undefined
  let shift = false

  const find = async (step: Step, needsEnabled: boolean): Promise<HTMLElement> => {
    if (!step.selectors?.length) throw new Error('The step has no selectors.')
    const { selectors } = step
    const timeout = step.timeout ?? TIMEOUT_MS
    let element: Element | undefined
    const start = Date.now()
    const ready = () => {
      // A fallback can match something else while the element itself is still to come.
      const waited = Date.now() - start >= Math.min(FALLBACK_MS, timeout / 2)
      element = resolve(doc, waited ? selectors : selectors.slice(0, 1), isVisible)
      return !!element && isVisible(element) && !(needsEnabled && isDisabled(element))
    }
    if (await until(ready, timeout, signal)) {
      lastTarget = element
      return element as HTMLElement
    }
    const seconds = `${Math.round(timeout / 100) / 10} s`
    const name = selectorLabel(selectors)
    if (!element) throw new Error(`No element matched "${name}" within ${seconds}.`)
    throw new Error(
      isVisible(element)
        ? `"${name}" was still disabled after ${seconds}.`
        : `"${name}" was still hidden after ${seconds}.`,
    )
  }

  const reveal = (element: Element) => {
    const rect = element.getBoundingClientRect()
    const visible =
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <= win.innerHeight &&
      rect.right <= win.innerWidth
    if (!visible) {
      element.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' })
    }
  }

  const keyTarget = (): HTMLElement => {
    const active = activeElement(doc)
    if (active && active !== doc.body) return active as HTMLElement
    return (lastTarget?.isConnected ? lastTarget : doc.body) as HTMLElement
  }

  const navigate = async (index: number, value: string): Promise<boolean> => {
    const { location } = win
    const url = new URL(value, location.href)
    if (url.origin !== location.origin) throw new Error('The page is on another origin.')
    const same = url.href === location.href
    const hashOnly = !same && url.href.split('#')[0] === location.href.split('#')[0]
    if (hashOnly) {
      location.hash = url.hash
      return true
    }
    if (!options.survivesLoad) {
      if (same) return false
      throw new Error(
        'This step loads another page. Turn on Load automatically for Recorder in Settings › Integrations so the replay can continue there.',
      )
    }
    options.onDone(index)
    if (same) location.reload()
    else location.assign(url.href)
    await sleep(NAVIGATION_MS, signal)
    throw new Error('The page did not load.')
  }

  const run = async (step: Step, index: number): Promise<boolean> => {
    if (step.target !== undefined && step.target !== 'main') {
      throw new Error('Steps in another window or frame cannot be replayed.')
    }
    if (Array.isArray(step.frame) && step.frame.length) {
      throw new Error('Steps in a frame cannot be replayed.')
    }
    switch (step.type) {
      case 'navigate':
        return navigate(index, step.url!)
      case 'click':
      case 'doubleClick': {
        const element = await find(step, true)
        reveal(element)
        clickElement(win, element, {
          offsetX: step.offsetX,
          offsetY: step.offsetY,
          touch: step.deviceType === 'touch',
          count: step.type === 'click' ? 1 : 2,
          secondary: step.button === 'secondary',
        })
        return true
      }
      case 'hover': {
        const element = await find(step, false)
        reveal(element)
        for (const type of ['over', 'enter', 'move']) {
          const bubbles = type !== 'enter'
          fire(win, element, 'PointerEvent', `pointer${type}`, { bubbles, pointerType: 'mouse' })
          fire(win, element, 'MouseEvent', `mouse${type}`, { bubbles })
        }
        return true
      }
      case 'change': {
        const value = step.masked ? secrets[index] : step.value
        if (!value && step.masked) return false
        const element = await find(step, true)
        reveal(element)
        changeElement(win, element, value ?? '')
        return true
      }
      case 'keyDown': {
        if (step.key === 'Shift') shift = true
        keyDown(win, keyTarget(), step.key!, shift)
        return true
      }
      case 'keyUp': {
        if (step.key === 'Shift') shift = false
        const key = step.key!
        fire(win, keyTarget(), 'KeyboardEvent', 'keyup', {
          key,
          code: key,
          keyCode: KEY_CODES[key] ?? 0,
          shiftKey: shift,
        })
        return true
      }
      case 'scroll': {
        const target = step.selectors?.length ? await find(step, false) : win
        target.scrollTo?.({ left: step.x ?? 0, top: step.y ?? 0, behavior: 'instant' })
        return true
      }
      case 'waitForElement': {
        const { selectors = [], count, operator = '>=', visible = true } = step
        const plain = !step.attributes && !step.properties && visible
        if (count === undefined && plain) {
          await find(step, false)
          return true
        }
        const timeout = step.timeout ?? TIMEOUT_MS
        if (await until(() => meets(doc, step), timeout, signal)) return true
        const name = selectorLabel(selectors)
        if (!visible) throw new Error(`"${name}" did not go away.`)
        if (!plain) throw new Error(`"${name}" did not have the expected attributes or properties.`)
        const found = resolveAll(doc, selectors).length
        throw new Error(`"${name}" matched ${found} elements, not ${operator} ${count}.`)
      }
      default:
        return false
    }
  }

  for (let index = from; index < steps.length; index++) {
    const step = steps[index]!
    options.onStep(index)
    await sleep(step.type === 'setViewport' ? 0 : options.delay, signal)
    const before = win.location.href
    const done = await run(step, index)
    if (!done) options.onSkip(index)
    options.onDone(index)
    const url = step.assertedEvents?.find((event) => event.type === 'navigation')?.url
    if (done && url !== undefined && step.type !== 'navigate') {
      const moved = () => win.location.href !== before
      await until(moved, url === before ? 500 : TIMEOUT_MS, signal)
    }
  }
}
