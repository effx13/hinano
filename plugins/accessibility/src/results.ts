export const IMPACTS = ['critical', 'serious', 'moderate', 'minor'] as const

export type Impact = (typeof IMPACTS)[number]

/** One element a rule failed on. */
export interface AuditNode {
  element: Element | undefined
  selector: string
  html: string
  summary: string
}

/** One rule with the elements it failed on. */
export interface AuditRule {
  id: string
  impact: Impact | undefined
  help: string
  description: string
  helpUrl: string
  tags: readonly string[]
  nodes: readonly AuditNode[]
}

/** One element the Tab key stops at. */
export interface TabStop {
  element: Element
  role: string
  /** The accessible name, which screen readers announce. */
  name: string
}

/** The outcome of a scan. */
export interface Audit {
  violations: AuditRule[]
  incomplete: AuditRule[]
  /** How many rules found nothing wrong. */
  passed: number
  tabStops: TabStop[]
}

const rank = (rule: AuditRule) => {
  const index = rule.impact ? IMPACTS.indexOf(rule.impact) : -1
  return index < 0 ? IMPACTS.length : index
}

const isBestPractice = (rule: AuditRule) => rule.tags.includes('best-practice')

/** Rules worst first, then by how many elements fail, without best practices unless asked. */
export function arrange(rules: readonly AuditRule[], bestPractices: boolean): AuditRule[] {
  return rules
    .filter((rule) => bestPractices || !isBestPractice(rule))
    .sort(
      (a, b) => rank(a) - rank(b) || b.nodes.length - a.nodes.length || a.id.localeCompare(b.id),
    )
}

/** How many elements fail, in total or for one impact. */
export function countNodes(rules: readonly AuditRule[], impact?: Impact): number {
  return rules.reduce(
    (sum, rule) => (impact && rule.impact !== impact ? sum : sum + rule.nodes.length),
    0,
  )
}

/** Where a rule comes from, such as `WCAG 1.4.3 (AA)` or `Best practice`. */
export function standardOf(rule: AuditRule): string {
  if (isBestPractice(rule)) return 'Best practice'
  const criteria = rule.tags.flatMap((tag) => {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag)
    return match ? [match.slice(1).join('.')] : []
  })
  const level = rule.tags.some((tag) => /^wcag2\d?aa$/.test(tag)) ? 'AA' : 'A'
  return `WCAG ${criteria.join(', ')} (${level})`
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Formats results as Markdown, to paste into an issue or a chat.
 *
 * @param url - Address of the page.
 * @param violations - Rules that failed.
 * @param incomplete - Rules a person has to check.
 * @param limit - How many elements to list for each rule.
 */
export function reportOf(
  url: string,
  violations: readonly AuditRule[],
  incomplete: readonly AuditRule[],
  limit = 10,
): string {
  const lines = ['# Accessibility report', '', url]
  const list = (title: string, rules: readonly AuditRule[]) => {
    if (!rules.length) return
    lines.push('', `## ${title} (${countNodes(rules)})`)
    for (const rule of rules) {
      const { id, impact, help, helpUrl, nodes } = rule
      lines.push('', `### ${help}`, '')
      lines.push(`${[id, impact, standardOf(rule)].filter(Boolean).join(', ')}. ${helpUrl}`, '')
      for (const { selector, html, summary } of nodes.slice(0, limit)) {
        lines.push(`- \`${selector}\``, `  - \`${oneLine(html)}\``, `  - ${oneLine(summary)}`)
      }
      if (nodes.length > limit) lines.push(`- ${nodes.length - limit} more`)
    }
  }
  list('Issues', violations)
  list('Needs review', incomplete)
  if (!violations.length && !incomplete.length) lines.push('', 'No issues found.')
  return `${lines.join('\n')}\n`
}
