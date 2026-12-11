import { idOf, isOwn, selectorsFor } from './selectors'
import { appendNavigation, appendStep, canNavigate, MAX_STEPS } from './steps'
import type { Selectors, Step } from './types'

/** Where recorded steps go. */
export interface RecordTarget {
  steps(): Step[]
  set(steps: Step[]): void
  /** Names of secret fields, which a form can put into the URL. */
  secretNames?: Set<string>
}

const KEYS = /^(Enter|Escape|Tab|Arrow(Up|Down|Left|Right))$/
const CONTROL =
  'a[href],button,summary,label,input,select,textarea,option,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option]'
const NOT_TEXT = /^(checkbox|radio|file|button|submit|reset|image|hidden)$/
const SECRET = /(^|\s)(cc-\S+|one-time-code|current-password|new-password)(\s|$)/i
const SECRET_NAME =
  /pass-?_?(word|wd|code|phrase)|pwd|secret|cvv|cvc|card-?_?(number|num|no\b)|(^|[-_])(pin|otp|ssn|csc)($|[-_])/i
const SECRET_PARAM = /token|^code$|api[-_]?key|signature|^sig$|session|^auth/i
const RECENT_MS = 2000
const POLL_MS = 200

/**
 * Whether what is typed into a field must never be recorded: passwords, one-time codes and
 * card details, going by the field's type, `autocomplete`, `name` and `id`, and any field the
 * browser shows as dots.
 */
export function isSecret(element: Element): boolean {
  if ((element as HTMLInputElement).type === 'password') return true
  if (SECRET.test(element.getAttribute('autocomplete') ?? '')) return true
  if (SECRET_NAME.test(element.getAttribute('name') ?? '') || SECRET_NAME.test(idOf(element))) {
    return true
  }
  const style = element.ownerDocument.defaultView?.getComputedStyle(element) as
    | { webkitTextSecurity?: string }
    | undefined
  return !!style?.webkitTextSecurity && style.webkitTextSecurity !== 'none'
}

const decode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Hides the values of secret parameters in a URL: fields of a form sent with `GET`, and tokens.
 *
 * @param url - The URL.
 * @param names - Names of the secret fields on the page the URL came from.
 * @returns The URL, with `***` for each secret value.
 */
export const hideSecrets = (url: string, names?: ReadonlySet<string>): string =>
  url.replace(/([?&#])([^=&#?]+)=[^&#]*/g, (text, start: string, key: string) => {
    const name = decode(key)
    return names?.has(name) || SECRET_NAME.test(name) || SECRET_PARAM.test(name)
      ? `${start}${key}=***`
      : text
  })

/** The `setViewport` step for the current window. */
export function viewportStep(win: Window): Step {
  const touch = win.navigator.maxTouchPoints > 0
  return {
    type: 'setViewport',
    width: win.innerWidth,
    height: win.innerHeight,
    deviceScaleFactor: win.devicePixelRatio || 1,
    isMobile: touch && win.innerWidth < 1024,
    hasTouch: touch,
    isLandscape: win.innerWidth > win.innerHeight,
  }
}

function targetOf(event: Event): HTMLElement | undefined {
  const node = event.composedPath()[0] as Node | undefined
  return node?.nodeType === 1 ? (node as HTMLElement) : undefined
}

function clickable(event: Event): Element | undefined {
  const path = event.composedPath() as Element[]
  return path.find((node) => node.nodeType === 1 && node.matches(CONTROL)) ?? targetOf(event)
}

function clickStep(
  type: string,
  element: Element,
  event: MouseEvent,
  selectors: Selectors = selectorsFor(element),
): Step {
  const { left, top, width, height } = element.getBoundingClientRect()
  const x = event.clientX - left
  const y = event.clientY - top
  // Clicks from the keyboard have no position, and tools would click outside the element.
  const inside = event.detail > 0 && x >= 0 && y >= 0 && x <= width && y <= height
  const step: Step = {
    type,
    target: 'main',
    selectors,
    offsetX: Math.round(inside ? x : width / 2),
    offsetY: Math.round(inside ? y : height / 2),
  }
  if ((event as PointerEvent).pointerType === 'touch') step.deviceType = 'touch'
  return step
}

/**
 * Records what the user does on the page. It only listens, in capture phase and passively, and
 * ignores events inside hinano's own UI and events scripts dispatch.
 *
 * @param win - Page window.
 * @param target - Receives the steps.
 * @param trustedOnly - Ignore events dispatched by scripts.
 * @returns A function that stops recording.
 */
export function recordEvents(
  win: Window & typeof globalThis,
  target: RecordTarget,
  trustedOnly = true,
): () => void {
  const doc = win.document
  const recorded = new WeakMap<Element, string>()
  const secrets = new WeakSet<Element>()
  const pressed = new Set<string>()
  const cleanups: Array<() => void> = []
  let lastElement: Element | undefined
  let pressedOn: { element: Element; selectors: Selectors } | undefined
  let lastAction = 0
  let lastGesture = 0
  let lastScroll = 0
  let forwarded: Element | null = null
  let href = win.location.href
  let width = win.innerWidth

  const push = (step: Step, element?: Element) => {
    const steps = target.steps()
    if (steps.length >= MAX_STEPS) return
    const next = appendStep(steps, step, !!element && element === lastElement)
    lastElement = element
    if (step.type !== 'scroll') lastAction = Date.now()
    target.set(next)
  }

  const checkUrl = (moved = false) => {
    if (win.location.href === href) return
    href = win.location.href
    const steps = target.steps()
    const caused = canNavigate(steps) && Date.now() - lastAction < RECENT_MS
    // A URL the app changed by itself, such as a synced search field, is not a step.
    if (caused || moved)
      target.set(appendNavigation(steps, hideSecrets(href, target.secretNames), doc.title, caused))
  }

  const listen = <E extends Event>(type: string, handler: (event: E) => void) => {
    const listener = (event: Event) => {
      if (trustedOnly && !event.isTrusted) return
      if (isOwn(event.composedPath()[0])) return
      try {
        handler(event as E)
      } catch (error) {
        // An uncaught error here would reach the page's error tracking.
        console.warn('[hinano] Could not record a step', error)
      }
    }
    const options = { capture: true, passive: true }
    win.addEventListener(type, listener, options)
    cleanups.push(() => win.removeEventListener(type, listener, options))
  }

  const markSecret = (element: Element): boolean => {
    if (!secrets.has(element) && isSecret(element)) {
      secrets.add(element)
      const name = element.getAttribute('name')
      if (name) target.secretNames?.add(name)
    }
    return secrets.has(element)
  }

  // Fields are looked at early, as a "show password" button can change their type later.
  listen('focusin', (event) => {
    const element = targetOf(event)
    if (element) markSecret(element)
  })

  // What the page does on press can change the element, such as its text.
  listen('pointerdown', (event) => {
    const element = clickable(event)
    pressedOn = element && { element, selectors: selectorsFor(element) }
  })

  listen<MouseEvent>('click', (event) => {
    checkUrl()
    const hit = targetOf(event)
    const element = clickable(event)
    if (!hit || !element || hit === doc.documentElement) return
    // The browser clicks the control of a tapped label, and the button Enter submits with.
    if (hit === forwarded || (pressed.has('Enter') && event.detail === 0)) return
    if (element.localName === 'label') {
      forwarded = (element as HTMLLabelElement).control
      setTimeout(() => (forwarded = null))
    }
    const known = pressedOn?.element === element ? pressedOn.selectors : undefined
    push(clickStep('click', element, event, known), element)
  })

  listen<MouseEvent>('dblclick', (event) => {
    const element = clickable(event)
    if (!element) return
    const known = element === lastElement ? target.steps().pop()?.selectors : undefined
    push(clickStep('doubleClick', element, event, known), element)
  })

  const onInput = (event: Event) => {
    const hit = targetOf(event)
    if (!hit) return
    const editable = hit.isContentEditable
    const element = (editable && hit.closest<HTMLElement>('[contenteditable]')) || hit
    const field = element as HTMLInputElement
    if (!editable && !/^(input|select|textarea)$/.test(element.localName)) return
    if (element.localName === 'input' && NOT_TEXT.test(field.type)) return
    checkUrl()
    const masked = markSecret(element)
    const value = masked ? '' : editable ? element.innerText : field.value
    if (event.type === 'change' && recorded.get(element) === value) return
    recorded.set(element, value)
    const step: Step = { type: 'change', target: 'main', value, selectors: selectorsFor(element) }
    if (masked) step.masked = true
    if (element.localName === 'select') step.control = 'select'
    push(step, element)
  }
  listen('input', onInput)
  listen('change', onInput)

  listen<KeyboardEvent>('keydown', (event) => {
    lastGesture = Date.now()
    if (!KEYS.test(event.key) || event.isComposing || event.repeat) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    checkUrl()
    const keys = event.shiftKey && !pressed.has('Shift') ? ['Shift', event.key] : [event.key]
    for (const key of keys) {
      pressed.add(key)
      push({ type: 'keyDown', target: 'main', key })
    }
  })
  listen<KeyboardEvent>('keyup', (event) => {
    if (pressed.delete(event.key)) push({ type: 'keyUp', target: 'main', key: event.key })
  })

  const gesture = () => {
    lastGesture = Date.now()
  }
  listen('wheel', gesture)
  listen('touchmove', gesture)
  listen('mousedown', (event) => {
    if (targetOf(event) === doc.documentElement) gesture()
  })

  listen('scroll', (event) => {
    const now = Date.now()
    // Scrolling the page does by itself is left out: replaying the cause repeats it.
    if (now - lastGesture > 1500 && now - lastScroll > 300) return
    lastScroll = now
    const hit = targetOf(event)
    const element = hit && hit !== doc.scrollingElement ? hit : undefined
    const step: Step = {
      type: 'scroll',
      target: 'main',
      x: Math.round(element ? element.scrollLeft : win.scrollX),
      y: Math.round(element ? element.scrollTop : win.scrollY),
    }
    const scrolled = element ?? doc.documentElement
    const steps = target.steps()
    const merges = scrolled === lastElement && steps[steps.length - 1]?.type === 'scroll'
    if (element && !merges) step.selectors = selectorsFor(element)
    push(step, scrolled)
  })

  listen('resize', () => {
    // A change of height alone is the keyboard or the address bar.
    if (win.innerWidth === width) return
    width = win.innerWidth
    push(viewportStep(win))
  })
  listen('popstate', () => checkUrl(true))
  listen('hashchange', () => checkUrl(true))
  const timer = setInterval(() => checkUrl(), POLL_MS)

  return () => {
    clearInterval(timer)
    checkUrl()
    cleanups.forEach((cleanup) => cleanup())
  }
}
