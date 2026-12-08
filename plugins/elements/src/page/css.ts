import type { CSSProperty, CSSRuleMatch } from '@hinano/protocol'

const MAX_RULES = 500

/** Splits text at top-level occurrences of `separator`, ignoring quotes, parens and brackets. */
export function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote = ''
  let start = 0

  for (let index = 0; index < text.length; index++) {
    const char = text[index]!
    if (quote) {
      if (char === '\\') index++
      else if (char === quote) quote = ''
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === '(' || char === '[') {
      depth++
    } else if (char === ')' || char === ']') {
      depth = Math.max(0, depth - 1)
    } else if (char === separator && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }

  parts.push(text.slice(start))
  return parts
}

/** Parses declarations such as `color: red; margin: 0 !important` into properties. */
export function parseDeclarations(text: string): CSSProperty[] {
  const result: CSSProperty[] = []
  for (const part of splitTopLevel(text.replace(/\/\*[\s\S]*?\*\//g, ''), ';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const name = part.slice(0, colon).trim()
    let value = part.slice(colon + 1).trim()
    if (!name) continue
    const important = /!\s*important\s*$/i.test(value)
    if (important) value = value.replace(/!\s*important\s*$/i, '').trim()
    result.push(important ? { name, value, important } : { name, value })
  }
  return result
}

/** Approximate selector specificity packed into one comparable number. */
export function specificity(selector: string): number {
  let ids = 0
  let classes = 0
  let types = 0
  const count = (kind: 'id' | 'class' | 'type') => () => {
    if (kind === 'id') ids++
    else if (kind === 'class') classes++
    else types++
    return ' '
  }

  selector
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '')
    .replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, count('class'))
    .replace(/::[\w-]+(?:\([^)]*\))?/g, count('type'))
    .replace(/:(?:is|not|has|matches)\(/g, ' (')
    .replace(/#[\w-]+/g, count('id'))
    .replace(/\.[\w-]+/g, count('class'))
    .replace(/:[\w-]+(?:\([^)]*\))?/g, count('class'))
    .replace(/(^|[\s>+~(,])[a-zA-Z][\w-]*/g, count('type'))

  return ids * 10_000 + classes * 100 + types
}

interface RuleLike {
  selectorText?: string
  style?: CSSStyleDeclaration
  cssRules?: CSSRuleList
  media?: MediaList
  conditionText?: string
  styleSheet?: CSSStyleSheet | null
  constructor: { name: string }
}

interface Found extends CSSRuleMatch {
  order: number
  weight: number
}

function rulesOf(sheet: CSSStyleSheet): CSSRuleList | undefined {
  try {
    return sheet.cssRules
  } catch {
    // Cross-origin stylesheets throw on access.
    return undefined
  }
}

function matches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector)
  } catch {
    return false
  }
}

interface MediaHost {
  __HINANO_MEDIA__?: {
    matchMedia?: Window['matchMedia']
    mediaText?(list: MediaList): string | undefined
  }
}

function sheetsFor(element: Element): CSSStyleSheet[] {
  const root = element.getRootNode() as Document | ShadowRoot
  const adopted = (root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []
  return [...Array.from(root.styleSheets ?? []), ...adopted]
}

/** CSS rules from the page's readable stylesheets that apply to an element, most specific first. */
export function matchedRules(element: Element): CSSRuleMatch[] {
  const win = element.ownerDocument.defaultView
  // The Rendering plugin rewrites media conditions while it emulates media features, and keeps
  // the authored texts and the page's own matchMedia here.
  const emulated = (win as MediaHost | null)?.__HINANO_MEDIA__
  const matchMedia = emulated?.matchMedia ?? win?.matchMedia
  const found: Found[] = []
  let order = 0

  const walk = (rules: CSSRuleList, sheet: CSSStyleSheet, media: string[]) => {
    for (const rule of Array.from(rules) as unknown as RuleLike[]) {
      if (found.length >= MAX_RULES) return
      order++

      if (rule.selectorText !== undefined && rule.style) {
        const matching = splitTopLevel(rule.selectorText, ',')
          .map((part) => part.trim())
          .filter((part) => matches(element, part))
        if (!matching.length) continue
        const match: Found = {
          selector: rule.selectorText,
          matchingSelectors: matching,
          origin: 'regular',
          properties: parseDeclarations(rule.style.cssText),
          order,
          weight: Math.max(...matching.map(specificity)),
        }
        if (sheet.href) match.styleSheetUrl = sheet.href
        if (media.length) match.media = media
        found.push(match)
      } else if (rule.styleSheet) {
        const imported = rulesOf(rule.styleSheet)
        if (imported) walk(imported, rule.styleSheet, media)
      } else if (rule.cssRules) {
        const authored = rule.media && emulated?.mediaText?.(rule.media)
        const condition = authored ?? rule.media?.mediaText ?? rule.conditionText
        if (rule.media && matchMedia && !matchMedia.call(win, rule.media.mediaText).matches)
          continue
        if (rule.constructor.name === 'CSSSupportsRule' && rule.conditionText) {
          if (win?.CSS?.supports && !win.CSS.supports(rule.conditionText)) continue
        }
        walk(rule.cssRules, sheet, condition ? [...media, condition] : media)
      }
    }
  }

  for (const sheet of sheetsFor(element)) {
    if (sheet.disabled) continue
    const rules = rulesOf(sheet)
    if (rules) walk(rules, sheet, [])
  }

  return found
    .sort((a, b) => b.weight - a.weight || b.order - a.order)
    .map(({ order: _order, weight: _weight, ...match }) => match)
}

/** Every computed property of an element, sorted by name. */
export function computedStyle(element: Element): CSSProperty[] {
  const win = element.ownerDocument.defaultView
  if (!win) return []
  const style = win.getComputedStyle(element)
  const result: CSSProperty[] = []
  for (let index = 0; index < style.length; index++) {
    const name = style[index]!
    result.push({ name, value: style.getPropertyValue(name) })
  }
  return result.sort((a, b) => a.name.localeCompare(b.name))
}
