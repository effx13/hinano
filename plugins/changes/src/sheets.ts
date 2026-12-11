/** A rule with declarations: a style rule, a keyframe, `@page` or `@font-face`. */
export type StyledRule = CSSRule & { style: CSSStyleDeclaration }

/** The document and the open shadow roots of the page, hinano's own left out. */
export function pageRoots(doc: Document): Array<Document | ShadowRoot> {
  const roots: Array<Document | ShadowRoot> = []
  const visit = (root: Document | ShadowRoot) => {
    roots.push(root)
    root.querySelectorAll('*').forEach(({ shadowRoot, localName }) => {
      if (shadowRoot && !localName.startsWith('hinano-')) visit(shadowRoot)
    })
  }
  visit(doc)
  return roots
}

/** The declarations of every rule in the page's readable stylesheets. */
export function readRules(roots: ReadonlyArray<Document | ShadowRoot>): Map<StyledRule, string> {
  const found = new Map<StyledRule, string>()
  const visit = (owner: { cssRules?: CSSRuleList }) => {
    let rules: CSSRule[]
    try {
      rules = Array.from(owner.cssRules ?? [])
    } catch {
      return
    }
    for (const rule of rules) {
      const { style, styleSheet } = rule as Partial<StyledRule & CSSImportRule>
      if (style) found.set(rule as StyledRule, style.cssText)
      visit(rule as CSSGroupingRule)
      if (styleSheet) visit(styleSheet)
    }
  }
  for (const root of roots) {
    for (const sheet of Array.from(root.styleSheets ?? [])) visit(sheet)
    for (const sheet of root.adoptedStyleSheets ?? []) visit(sheet)
  }
  return found
}

/** The selector of a rule, with the at-rules and selectors around it in front. */
export function rulePath(rule: CSSRule): string[] {
  const { selectorText, keyText, style, cssText } = rule as Partial<CSSStyleRule & CSSKeyframeRule>
  const head = cssText?.includes('{') ? cssText.split('{')[0]!.trim() : ''
  const own = selectorText ?? keyText ?? (style && head && !head.startsWith('@') ? '' : head)
  return [...(rule.parentRule ? rulePath(rule.parentRule) : []), ...(own ? [own] : [])]
}

/** The file name, or the kind, of the stylesheet a rule is in. */
export function sheetLabel(sheet: CSSStyleSheet | null): string {
  if (sheet?.href)
    return (
      sheet.href
        .replace(/[?#].*/, '')
        .split('/')
        .pop() || sheet.href
    )
  return sheet?.ownerNode ? '<style>' : 'Constructed stylesheet'
}

/** The `<style>` or `<link>` a rule is from. A constructed stylesheet has none. */
export function ownerOf(rule: CSSRule): Node | null {
  let sheet = rule.parentStyleSheet
  while (sheet?.parentStyleSheet) sheet = sheet.parentStyleSheet
  return sheet?.ownerNode ?? null
}

/** Whether a rule that came from `owner` no longer applies. */
export const isRuleGone = (rule: CSSRule, owner: Node | null): boolean =>
  !rule.parentStyleSheet || ownerOf(rule) !== owner || owner?.isConnected === false
