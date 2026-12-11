import type { Audit, AuditRule, Impact, TabStop } from './results'
import { collectTabOrder, MAX_STOPS } from './tab-order'

interface AxeNode {
  element?: Element
  target: unknown[]
  html: string
  failureSummary?: string
}

interface AxeRule {
  id: string
  impact?: string | null
  help: string
  description: string
  helpUrl: string
  tags: string[]
  nodes: AxeNode[]
}

/** The part of axe-core the panel calls. */
export interface Axe {
  run(
    context: unknown,
    options: unknown,
  ): Promise<{ violations: AxeRule[]; incomplete: AxeRule[]; passes: unknown[] }>
  setup(node: Element): unknown
  teardown(): void
  commons: {
    aria: { getRole(element: Element): string | null }
    text: { accessibleText(element: Element): string }
  }
  frameMessenger(messenger: { open(): void; post(): boolean }): void
}

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

let loading: Promise<Axe> | undefined

/** Loads the private copy of axe-core on first use, without its window message listener. */
export function loadAxe(): Promise<Axe> {
  return (loading ??= import('axe-core').then(
    (module) => {
      const axe = (module.default ?? module) as unknown as Axe
      axe.frameMessenger({ open: () => {}, post: () => false })
      return axe
    },
    (error) => {
      loading = undefined
      throw error
    },
  ))
}

/** Text of an axe target: one selector, or a path through shadow roots. */
export function targetText(target: readonly unknown[]): string {
  return target.map((part) => (Array.isArray(part) ? part.join(' >>> ') : String(part))).join(' ')
}

function toRules(rules: readonly AxeRule[]): AuditRule[] {
  return rules.map((rule) => ({
    id: rule.id,
    impact: (rule.impact ?? undefined) as Impact | undefined,
    help: rule.help,
    description: rule.description,
    helpUrl: rule.helpUrl,
    tags: rule.tags,
    nodes: rule.nodes.map((node) => ({
      element: node.element,
      selector: targetText(node.target),
      html: node.html,
      summary: node.failureSummary ?? '',
    })),
  }))
}

/** Reads the role and accessible name of the page's tab stops, as axe-core works them out. */
export function describeTabStops(
  axe: Axe,
  doc: Document,
  elements = collectTabOrder(doc).slice(0, MAX_STOPS),
): TabStop[] {
  try {
    axe.setup(doc.documentElement)
    return elements.map((element) => {
      try {
        return {
          element,
          role: axe.commons.aria.getRole(element) ?? element.localName,
          name: axe.commons.text.accessibleText(element).replace(/\s+/g, ' ').trim(),
        }
      } catch {
        return { element, role: element.localName, name: '' }
      }
    })
  } catch {
    return []
  } finally {
    axe.teardown()
  }
}

/**
 * Runs the WCAG 2.2 A/AA and best-practice rules on a document. Frames are not entered and
 * nothing is fetched. The build makes axe-core skip hinano's own elements, so that they do not
 * count in rules about the whole page either.
 */
export async function runAudit(axe: Axe, doc: Document): Promise<Audit> {
  const { violations, incomplete, passes } = await axe.run(
    { include: [doc] },
    {
      runOnly: { type: 'tag', values: TAGS },
      // frame-tested only says that frames were skipped, on every page that has one.
      rules: { 'target-size': { enabled: true }, 'frame-tested': { enabled: false } },
      resultTypes: ['violations', 'incomplete'],
      elementRef: true,
      iframes: false,
      preload: false,
    },
  )
  return {
    violations: toRules(violations),
    incomplete: toRules(incomplete),
    passed: passes.length,
    tabStops: describeTabStops(axe, doc),
  }
}
