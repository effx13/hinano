import { isOwn, nestSelector, splitTop } from './selectors'

/** A document or an open shadow root, where stylesheets apply. */
export type Root = Document | ShadowRoot

/** Where a stylesheet comes from. */
export type SheetKind = 'external' | 'inline' | 'adopted'

/** A stylesheet of the page and where it applies. */
export interface SheetInfo {
  sheet: CSSStyleSheet
  /** Stays the same when the page replaces the text of a `<style>` element. */
  owner: object
  kind: SheetKind
  name: string
  url?: string
  roots: Root[]
  /** Media queries of the `<link>`, `<style>` or `@import` that loads it. */
  media: string[]
  /** The rules, or `undefined` when the browser refuses to show them (cross-origin). */
  rules?: CSSRuleList
}

/** A style rule found by {@link walkRules}. */
export interface RuleInfo {
  /** The rule's selector list as written, for display. */
  selector: string
  /** The selector list with nesting resolved. */
  resolved: string
  /** Its declarations, without nested rules. */
  declarations: string
  /** Enclosing at-rules and parent selectors, outermost first. */
  conditions: string[]
  /** Media queries that must match for the rule to apply. */
  media: string[]
  /** Whether every enclosing `@supports` holds. */
  supported: boolean
  /** Whether these are declarations written between a parent's nested rules. */
  bare?: boolean
}

/** What {@link walkRules} yields: a style rule, or an `@media` query. */
export type Walked = { rule: RuleInfo } | { query: string }

/**
 * Lists every element of the page, going into open shadow roots and skipping hinano.
 *
 * @param doc - The page's document.
 * @param roots - Filled with the document and each open shadow root found.
 * @returns A generator that yields while it works and returns the elements.
 */
export function* collectElements(doc: Document, roots: Root[]): Generator<void, Element[]> {
  const elements: Element[] = []
  roots.push(doc)
  for (let at = 0; at < roots.length; at++) {
    const found = Array.from(roots[at]!.querySelectorAll('*'))
    for (let index = 0; index < found.length; index++) {
      const element = found[index]!
      if (index % 500 === 499) yield
      if (isOwn(element)) continue
      elements.push(element)
      if (element.shadowRoot) roots.push(element.shadowRoot)
    }
    yield
  }
  return elements
}

function readRules(sheet: CSSStyleSheet): CSSRuleList | undefined {
  try {
    return sheet.cssRules ?? undefined
  } catch {
    return undefined
  }
}

function fileName(url: string): string {
  try {
    const { pathname, host, protocol } = new URL(url, location.href)
    if (protocol === 'data:' || protocol === 'blob:') return `${protocol} stylesheet`
    return /[^/]+(?=\/*$)/.exec(pathname)?.[0] ?? host
  } catch {
    return url
  }
}

/**
 * Reads a stylesheet's own media query.
 *
 * @returns One query list, or an empty array when there is none.
 */
export const mediaOf = (media: MediaList | null | undefined) =>
  media?.mediaText && media.mediaText !== 'all' ? [media.mediaText] : []

/**
 * Lists the stylesheets of the given roots, including imported and constructed ones.
 *
 * @param roots - From {@link collectElements}.
 */
export function collectSheets(roots: readonly Root[]): SheetInfo[] {
  const result: SheetInfo[] = []
  const known = new Map<CSSStyleSheet, SheetInfo>()
  let inline = 0
  let adopted = 0

  const add = (sheet: CSSStyleSheet, root: Root, media: string[], constructed: boolean) => {
    const before = known.get(sheet)
    if (before) {
      if (!before.roots.includes(root)) before.roots.push(root)
      return
    }
    const node = sheet.ownerNode as Element | null
    const kind = constructed ? 'adopted' : sheet.href ? 'external' : 'inline'
    const all = media.concat(mediaOf(sheet.media))
    const info: SheetInfo = {
      sheet,
      owner: node ?? sheet,
      kind,
      name: sheet.href
        ? fileName(sheet.href)
        : constructed
          ? `Constructed ${++adopted}`
          : `<style>${node?.id ? `#${node.id}` : ` ${++inline}`}`,
      url: sheet.href ?? undefined,
      roots: [root],
      media: all,
      rules: readRules(sheet),
    }
    known.set(sheet, info)
    result.push(info)
    for (const rule of Array.from(info.rules ?? [])) {
      if (rule.type === 1) break
      const { styleSheet, media: list } = rule as CSSImportRule
      if (rule.type === 3 && styleSheet) add(styleSheet, root, all.concat(mediaOf(list)), false)
    }
  }

  roots.forEach((root) => {
    Array.from(root.styleSheets ?? []).forEach((sheet) => add(sheet, root, [], false))
    const constructed = (root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets
    Array.from(constructed ?? []).forEach((sheet) => add(sheet, root, [], true))
  })
  return result
}

function supports(condition: string): boolean {
  try {
    return CSS.supports(condition)
  } catch {
    return true
  }
}

interface Scope {
  parent?: string
  conditions: string[]
  media: string[]
  supported: boolean
}

function inScope(selector: string, start: string | null | undefined): string {
  const by = start ? `:is(${start})` : '*'
  return splitTop(selector, ',')
    .map((item) => item.replace(/:scope\b|&/g, by))
    .join(', ')
}

/**
 * Walks the style rules of a stylesheet, going into `@media`, `@supports`, `@layer`,
 * `@container`, `@scope`, `@starting-style` and nested rules. Imported stylesheets are not
 * followed, since {@link collectSheets} lists them.
 *
 * @param rules - From {@link SheetInfo.rules}.
 */
export function* walkRules(
  rules: ArrayLike<CSSRule>,
  scope: Scope = { conditions: [], media: [], supported: true },
): Generator<Walked> {
  const { conditions, media, supported, parent } = scope
  for (const rule of Array.from(rules)) {
    const { cssRules } = rule as CSSGroupingRule
    if (rule.type === 1) {
      const { selectorText: selector, style } = rule as CSSStyleRule
      const resolved = parent ? nestSelector(parent, selector) : selector
      const nested = cssRules?.length
      if (style.length || !nested) {
        const declarations = style.cssText
        yield { rule: { selector, resolved, declarations, conditions, media, supported } }
      }
      if (nested) {
        const inner = conditions.concat(selector)
        yield* walkRules(cssRules, { ...scope, parent: resolved, conditions: inner })
      }
    } else if (rule.type === 4) {
      const query = (rule as CSSMediaRule).media.mediaText
      yield { query }
      yield* walkRules(cssRules, {
        ...scope,
        conditions: conditions.concat(`@media ${query}`),
        media: media.concat(query),
      })
    } else if (rule.type === 12) {
      const condition = (rule as CSSSupportsRule).conditionText
      yield* walkRules(cssRules, {
        ...scope,
        conditions: conditions.concat(`@supports ${condition}`),
        supported: supported && supports(condition),
      })
    } else if (!rule.type) {
      const text = rule.cssText
      const { style } = rule as CSSStyleRule
      if (cssRules && /^@(?:layer|container|scope|starting-style)/.test(text)) {
        const inner = {
          ...scope,
          conditions: conditions.concat(text.slice(0, text.indexOf('{')).trim()),
        }
        const { start } = rule as CSSRule & { start?: string | null }
        for (const item of walkRules(cssRules, inner)) {
          if ('rule' in item && text.startsWith('@scope'))
            item.rule.resolved = inScope(item.rule.resolved, start)
          yield item
        }
      } else if (style && parent && !text.startsWith('@')) {
        yield {
          rule: {
            selector: parent,
            resolved: parent,
            declarations: style.cssText,
            conditions,
            media,
            supported,
            bare: true,
          },
        }
      }
    }
  }
}
