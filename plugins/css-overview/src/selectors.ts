/** How a style rule's selector is written, as counted by Chrome's CSS overview. */
export type SelectorKind = 'type' | 'id' | 'class' | 'universal' | 'attribute' | 'complex'

/** One way to look for the elements a selector styles. */
export interface Probe {
  /**
   * `query` searches a root, `host` tests the shadow host, and `slotted` tests the host's
   * children.
   */
  kind: 'query' | 'host' | 'slotted'
  selector: string
}

const IDENT = '(?:[-\\w\\u0080-\\uffff]|\\\\.)+'

const KINDS: ReadonlyArray<readonly [SelectorKind, RegExp]> = [
  ['universal', /^\*$/],
  ['id', /* @__PURE__ */ new RegExp(`^#${IDENT}$`)],
  ['class', /* @__PURE__ */ new RegExp(`^\\.${IDENT}$`)],
  ['attribute', /^\[[^\]]*\]$/],
  ['type', /* @__PURE__ */ new RegExp(`^${IDENT}$`)],
]

// Pseudo-classes the DOM alone decides. The rest depend on user actions or form state.
const STRUCTURAL =
  /^:(?:(?:first|last|only)-(?:child|of-type)|nth-.*|empty|root|scope|defined|lang|dir|disabled|enabled|required|optional|link|any-link)$/

const ESCAPE = /\\(?:[\da-f]{1,6}\s?|[^])/iy

function escapeEnd(text: string, start: number): number {
  ESCAPE.lastIndex = start
  return ESCAPE.test(text) ? ESCAPE.lastIndex : start + 1
}

const CLOSE: Record<string, string> = { '(': ')', '[': ']', '"': '"', "'": "'" }

function groupEnd(text: string, start: number): number {
  const open = text[start]!
  const close = CLOSE[open]!
  const quoted = open === close
  let index = start + 1
  while (index < text.length) {
    const char = text[index]!
    if (char === close) return index + 1
    if (char === '\\') index = escapeEnd(text, index)
    else if (!quoted && CLOSE[char]) index = groupEnd(text, index)
    else index++
  }
  return index
}

function tokenEnd(text: string, index: number): number {
  const char = text[index]!
  if (char === '\\') return escapeEnd(text, index)
  return CLOSE[char] ? groupEnd(text, index) : index + 1
}

/**
 * Splits CSS text at a separator, ignoring separators inside strings, brackets and
 * parentheses.
 *
 * @param text - A selector list, declaration list or similar.
 * @param separator - A single character.
 * @returns Trimmed, non-empty parts.
 */
export function splitTop(text: string, separator: string): string[] {
  const parts: string[] = []
  let from = 0
  let index = 0
  while (index < text.length) {
    if (text[index] === separator) {
      parts.push(text.slice(from, index))
      from = ++index
    } else index = tokenEnd(text, index)
  }
  parts.push(text.slice(from))
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** Classifies one selector (not a list). Anything but a single simple selector is `complex`. */
export function selectorKind(selector: string): SelectorKind {
  return KINDS.find(([, pattern]) => pattern.test(selector))?.[0] ?? 'complex'
}

const dense = (text: string) => text.replace(/\s+/g, '')

/**
 * Removes pseudo-elements and the pseudo-classes that depend on user actions or form state,
 * so the selector matches every element it could style: `a:hover::after` becomes `a`.
 *
 * @param selector - One selector, not a list.
 * @returns A selector that matches at least what the original could.
 *
 * @example
 * relaxSelector('.menu > :hover') // '.menu > *'
 * relaxSelector('a:not(:focus)') // 'a'
 */
export function relaxSelector(selector: string): string {
  const text = selector.trim()
  let out = ''
  let compound = ''
  let index = 0
  while (index < text.length) {
    const char = text[index]!
    const start = index
    if (char === ':') {
      const name = /^::?[-\w]+/.exec(text.slice(index))?.[0] ?? ':'
      index += name.length
      let body = ''
      if (text[index] === '(') {
        const end = groupEnd(text, index)
        body = text.slice(index + 1, end - 1)
        index = end
      }
      if (/^:(?:is|where|has|matches)$/.test(name)) {
        compound += `${name}(${splitTop(body, ',').map(relaxSelector).join(', ')})`
      } else if (name === ':not') {
        const same = splitTop(body, ',').every((item) => dense(relaxSelector(item)) === dense(item))
        if (same) compound += text.slice(start, index)
      } else if (STRUCTURAL.test(name)) {
        compound += text.slice(start, index)
      }
    } else if (/[\s>+~]/.test(char)) {
      const run = /^[\s>+~]+/.exec(text.slice(index))![0]
      index += run.length
      const combinator = run.trim()
      if (start > 0) out += `${compound || '*'} `
      if (combinator) out += `${combinator} `
      compound = ''
    } else {
      index = tokenEnd(text, index)
      compound += text.slice(start, index)
    }
  }
  return out + (compound || '*')
}

function lastCompound(selector: string): string {
  let from = 0
  let index = 0
  while (index < selector.length) {
    if (/[\s>+~]/.test(selector[index]!)) from = ++index
    else index = tokenEnd(selector, index)
  }
  return selector.slice(from) || '*'
}

function replaceNesting(text: string, by: string): string | undefined {
  let out = ''
  let found = false
  let index = 0
  while (index < text.length) {
    const start = index
    const char = text[index]!
    if (char === '&') {
      found = true
      out += by
      index++
      continue
    }
    index = char === '(' ? index + 1 : tokenEnd(text, index)
    out += text.slice(start, index)
  }
  return found ? out : undefined
}

/**
 * Resolves a nested rule's selector list against its parent rule's.
 *
 * @param parent - The parent's selector list, already resolved.
 * @param child - The nested rule's selector list, such as `&:hover, > .icon`.
 * @returns A selector list that needs no nesting.
 *
 * @example
 * nestSelector('.card', '&.open, .title') // ':is(.card).open, :is(.card) .title'
 */
export function nestSelector(parent: string, child: string): string {
  const by = `:is(${parent})`
  return splitTop(child, ',')
    .map((item) => replaceNesting(item, by) ?? `${by} ${item}`)
    .join(', ')
}

function argument(text: string, name: RegExp): string | undefined {
  const match = name.exec(text)
  if (!match) return undefined
  const open = match.index + match[0].length
  return text[open] === '(' ? text.slice(open + 1, groupEnd(text, open) - 1) : ''
}

/**
 * Turns a rule's selector list into probes for {@link matches}.
 *
 * @param list - A selector list without nesting. See {@link nestSelector}.
 * @param shadow - Whether the rule's stylesheet belongs to a shadow root.
 */
export function probesOf(list: string, shadow: boolean): Probe[] {
  return splitTop(list, ',').map((item): Probe => {
    const selector = relaxSelector(item)
    if (!shadow) return { kind: 'query', selector }
    const slotted = argument(item, /::slotted/)
    if (slotted) return { kind: 'slotted', selector: relaxSelector(slotted) }
    const host = argument(item, /:host\b(?!-)/)
    const context = item.includes(':host-context')
    if (host === undefined && !context) return { kind: 'query', selector }
    const last = lastCompound(selector)
    if (last !== selector) return { kind: 'query', selector: last }
    return { kind: 'host', selector: host ? relaxSelector(host) : '*' }
  })
}

/** Whether an element belongs to hinano and should be left out. */
export const isOwn = (element: Element) => element.localName.startsWith('hinano-')

/**
 * Whether a probe finds an element.
 *
 * @param probe - From {@link probesOf}.
 * @param root - Where the rule's stylesheet applies: the document or a shadow root.
 * @returns `true` also for selectors the browser cannot look up, so a rule is never called
 * unused by mistake. hinano's own elements do not count.
 */
export function matches(probe: Probe, root: Document | ShadowRoot): boolean {
  try {
    if (probe.kind === 'query') {
      const found = root.querySelector(probe.selector)
      if (!found || !isOwn(found)) return !!found
      return Array.from(root.querySelectorAll(probe.selector)).some((item) => !isOwn(item))
    }
    const { host } = root as ShadowRoot
    if (probe.kind === 'host') return host.matches(probe.selector)
    return Array.from(host.children).some((item) => item.matches(probe.selector))
  } catch {
    return true
  }
}
