import type { CSSProperty, CSSRuleMatch } from '@hinano/protocol'
import { isInherited } from '../cascade'
import type { InheritedStyles, MatchedStyles, RuleStyle, StyleEdit } from '../protocol'

const MAX_RULES = 500

/** Splits text at top-level occurrences of `separator`, ignoring quotes, comments, parens and brackets. */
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
    } else if (char === '/' && text[index + 1] === '*') {
      index = text.indexOf('*/', index + 2) + 1 || text.length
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

/**
 * Parses declarations such as `color: red; margin: 0 !important` into properties. A declaration
 * inside a comment comes back as `disabled`.
 */
export function parseDeclarations(text: string): CSSProperty[] {
  const result: CSSProperty[] = []
  for (let part of splitTopLevel(text, ';')) {
    for (let comment; (comment = /^\s*\/\*([\s\S]*?)\*\//.exec(part));) {
      const [property] = parseDeclarations(comment[1]!)
      if (property) result.push({ ...property, disabled: true })
      part = part.slice(comment[0].length)
    }
    const match = /^\s*([^\s:]+)\s*:\s*([\s\S]*?)\s*(!\s*important\s*)?$/i.exec(part)
    if (!match) continue
    const property: CSSProperty = { name: match[1]!, value: match[2]! }
    if (match[3]) property.important = true
    result.push(property)
  }
  return result
}

/** Approximate selector specificity packed into one comparable number. */
export function specificity(selector: string): number {
  let total = 0
  const add = (by: number) => () => {
    total += by
    return ' '
  }

  let text = selector
    .replace(/\\./g, '_')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '')
    .replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, add(100))
  for (let before = ''; before !== text;) {
    before = text
    text = text.replace(
      /(::?)([\w-]+)\(([^()]*)\)/g,
      (_, colons: string, name: string, list: string) => {
        if (/^(is|not|has)$/.test(name)) total += Math.max(...list.split(',').map(specificity))
        else if (name !== 'where') total += colons[1] ? 1 : 100
        return ''
      },
    )
  }
  text
    .replace(/::[\w-]+/g, add(1))
    .replace(/#[\w-]+/g, add(10_000))
    .replace(/[.:][\w-]+/g, add(100))
    .replace(/[a-zA-Z][\w-]*/g, add(1))
  return total
}

interface RuleLike {
  selectorText?: string
  style?: CSSStyleDeclaration
  cssRules?: CSSRuleList
  media?: MediaList
  conditionText?: string
  containerName?: string
  styleSheet?: CSSStyleSheet | null
  layerName?: string | null
  name?: string
  nameList?: string[]
  constructor: { name: string }
}

/** A cascade layer. Its path is its position among its siblings, below its parents' positions. */
interface Layer {
  path: number[]
  children: Map<string, Layer>
}

interface Scope {
  sheet: CSSStyleSheet
  media: string[]
  groups: string[]
  layer: Layer
  selector?: string
  shown?: string
}

interface Found {
  match: CSSRuleMatch
  owner: Element
  path: number[]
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

function closest(element: Element | null, selector: string): Element | null {
  try {
    return element && element.closest(selector)
  } catch {
    return null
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

function layerOf(layer: Layer, name: string | null | undefined): Layer {
  if (name == null) return layer
  for (const part of name.split('.')) {
    const { children, path } = layer
    const key = part || `${children.size}`
    if (!children.has(key)) {
      children.set(key, { path: [...path, children.size], children: new Map() })
    }
    layer = children.get(key)!
  }
  return layer
}

// Declarations outside any layer beat the ones in it, so a missing position comes last.
function compareLayers(a: number[], b: number[]): number {
  for (let index = 0; index < a.length || index < b.length; index++) {
    const difference = (a[index] ?? Infinity) - (b[index] ?? Infinity)
    if (difference) return difference
  }
  return 0
}

const PSEUDO = /^(.*?)::?(before|after|marker|placeholder|selection)$/

function hasPseudo(element: Element, name: string): boolean {
  if (name === 'placeholder') return name in element
  const win = element.ownerDocument.defaultView!
  return (
    !/^(before|after)$/.test(name) ||
    !/^(none|normal)$/.test(win.getComputedStyle(element, `::${name}`).content)
  )
}

/** Reads the page's CSS rules and edits them through the CSSOM. */
export function createStyles() {
  const objects: object[] = []
  const edits = new WeakMap<CSSStyleDeclaration, { cssText: string; properties: CSSProperty[] }>()

  const idOf = (object: object) => {
    const index = objects.indexOf(object)
    return index < 0 ? objects.push(object) - 1 : index
  }

  /** A style's declarations, with the disabled and invalid ones of the last edit. */
  const read = (style: CSSStyleDeclaration): CSSProperty[] => {
    const edit = edits.get(style)
    return edit?.cssText === style.cssText ? edit.properties : parseDeclarations(style.cssText)
  }

  // Assigning cssText would lose longhands the browser cannot write out after `border: var(--x)`.
  const write = (style: CSSStyleDeclaration, text: string) => {
    const properties = parseDeclarations(text)
    const active = properties.filter((property) => !property.disabled)
    for (const { name, value } of parseDeclarations(style.cssText)) {
      if (value || !active.some((property) => property.name === name)) style.removeProperty(name)
    }
    for (const { name, value, important } of active) {
      const loses = active.some((other) => other.important && other.name === name)
      if (value && (important || !loses)) {
        style.setProperty(name, value, important ? 'important' : '')
      }
    }
    edits.set(style, { cssText: style.cssText, properties })
  }

  const styleInfo = (style: CSSStyleDeclaration, styleSheetId: string): RuleStyle => {
    const line = idOf(style)
    const range = { startLine: line, startColumn: 0, endLine: line, endColumn: 0 }
    return { styleSheetId, range, cssText: style.cssText }
  }

  const collect = (element: Element): Found[] => {
    const win = element.ownerDocument.defaultView
    // The Rendering plugin rewrites media conditions while it emulates media features, and keeps
    // the authored texts and the page's own matchMedia here.
    const emulated = (win as MediaHost | null)?.__HINANO_MEDIA__
    const matchMedia = emulated?.matchMedia ?? win?.matchMedia
    const found: Found[] = []
    let own = 0

    const add = (
      rule: RuleLike,
      { sheet, media, groups, layer }: Scope,
      selector: string,
      shown: string,
    ) => {
      const push = (owner: Element, matching: string[], pseudoType?: string) => {
        if (owner === element) own++
        const match: CSSRuleMatch = {
          selector: shown,
          matchingSelectors: matching,
          origin: 'regular',
          properties: read(rule.style!),
          style: styleInfo(rule.style!, `${idOf(sheet)}`),
          pseudoType,
          groups,
        }
        if (sheet.href) match.styleSheetUrl = sheet.href
        if (media.length) match.media = media
        found.push({
          match,
          owner,
          path: layer.path,
          weight: Math.max(...matching.map(specificity)),
        })
      }

      const parts = splitTopLevel(selector, ',').map((part) => part.trim())
      const owner = closest(element, selector)
      if (owner === element || (owner && Array.from(rule.style!).some(isInherited))) {
        push(
          owner,
          parts.filter((part) => closest(owner, part) === owner),
        )
      }
      for (const part of parts) {
        const [, base = '', pseudo] = PSEUDO.exec(part) ?? []
        const subject = base.replace(/(^|[\s>+~])$/, '$1*')
        if (pseudo && closest(element, subject) === element && hasPseudo(element, pseudo)) {
          push(element, [part], pseudo)
        }
      }
    }

    const walk = (rules: CSSRuleList, scope: Scope) => {
      for (const rule of Array.from(rules) as unknown as RuleLike[]) {
        if (own >= MAX_RULES) return
        const kind = /^CSS(\w+?)(?:Block)?Rule$/.exec(rule.constructor.name)?.[1]
        const { selectorText } = rule

        if (rule.style && (selectorText !== undefined || (scope.selector && !rule.cssRules))) {
          const parent = `:is(${scope.selector})`
          const selector =
            scope.selector && selectorText
              ? splitTopLevel(selectorText, ',')
                  .map((part) => (/&/.test(part) ? part : `& ${part}`).replace(/&/g, parent))
                  .join()
              : (selectorText ?? scope.selector!)
          const shown = selectorText ?? scope.shown!
          add(rule, scope, selector, shown)
          if (rule.cssRules?.length) {
            const groups = [...scope.groups, shown]
            walk(rule.cssRules, { ...scope, groups, selector, shown })
          }
          continue
        }

        rule.nameList?.forEach((name) => layerOf(scope.layer, name))
        const inner = rule.styleSheet ? rulesOf(rule.styleSheet) : rule.cssRules
        if (!inner || kind === 'StartingStyle') continue
        const media = rule.media?.mediaText
        if (media && matchMedia && !matchMedia.call(win, media).matches) continue
        if (kind === 'Supports' && win?.CSS?.supports?.(rule.conditionText!) === false) continue

        const condition =
          (rule.media && emulated?.mediaText?.(rule.media)) ?? (media || rule.conditionText)
        const name = kind === 'Layer' ? rule.name : rule.layerName
        walk(inner, {
          ...scope,
          sheet: rule.styleSheet ?? scope.sheet,
          groups: [
            ...scope.groups,
            ...(name == null ? [] : [`@layer ${name}`]),
            ...(condition ? [`@${media ? 'media' : kind!.toLowerCase()} ${condition}`] : []),
          ],
          media: condition ? [...scope.media, condition] : scope.media,
          layer: layerOf(scope.layer, name),
        })
      }
    }

    const layer: Layer = { path: [], children: new Map() }
    for (const sheet of sheetsFor(element)) {
      const rules = sheet.disabled ? undefined : rulesOf(sheet)
      if (rules) walk(rules, { sheet, media: [], groups: [], layer })
    }
    return found.reverse().sort((a, b) => compareLayers(b.path, a.path) || b.weight - a.weight)
  }

  return {
    write,
    clear: () => objects.splice(0),

    /** The rules and inline styles that apply to an element or that it inherits from. */
    matched(element: Element, idOfNode: (node: Node) => number): MatchedStyles {
      const found = collect(element)
      found.forEach(({ match, path }, index) => {
        const previous = found[index - 1]
        match.layer = previous ? previous.match.layer! + +!!compareLayers(path, previous.path) : 0
      })
      const stylesOf = (owner: Element): InheritedStyles => {
        const style = (owner as HTMLElement).style as CSSStyleDeclaration | undefined
        return {
          nodeId: idOfNode(owner),
          inlineStyle: style && read(style),
          matchedCSSRules: found.filter((item) => item.owner === owner).map(({ match }) => match),
        }
      }
      const inherited = []
      for (let owner = element.parentElement; owner; owner = owner.parentElement) {
        inherited.push(stylesOf(owner))
      }
      return { ...stylesOf(element), inherited }
    },

    /** Replaces the declarations of rules found by {@link matched}. */
    setTexts(list: StyleEdit[]) {
      return list.map(({ styleSheetId, range, text }) => {
        const style = objects[range.startLine] as CSSStyleDeclaration | undefined
        if (!style) throw new Error('The rule is no longer available')
        write(style, text)
        return styleInfo(style, styleSheetId)
      })
    },
  }
}

/** Every computed property of an element, sorted by name. */
export function computedStyle(element: Element): CSSProperty[] {
  const win = element.ownerDocument.defaultView
  if (!win) return []
  const style = win.getComputedStyle(element)
  return Array.from(style, (name) => ({ name, value: style.getPropertyValue(name) })).sort((a, b) =>
    a.name.localeCompare(b.name),
  )
}
