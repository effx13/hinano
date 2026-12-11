import { diffLines, splitMarkup } from './diff'
import type { DiffLine } from './diff'
import { labelOf, selectorOf } from './dom'
import { isRule } from './journal'
import { rulePath } from './sheets'
import type { Change, Pair, StyleChange } from './journal'

function pairLines(pair: Pair, text: (value: string) => string): DiffLine[] {
  const lines: DiffLine[] = []
  if (pair.before !== undefined) lines.push({ type: 'remove', text: text(pair.before) })
  if (pair.after !== undefined) lines.push({ type: 'add', text: text(pair.after) })
  return lines
}

export function linesOf(change: Change): DiffLine[] {
  switch (change.kind) {
    case 'style':
      return Array.from(change.properties).flatMap(([name, pair]) =>
        pairLines(pair, (value) => `${name}: ${value};`),
      )
    case 'attribute':
      return pairLines(change, (value) => `${change.name}="${value.replace(/"/g, '&quot;')}"`)
    case 'storage':
      return pairLines(change, (value) => `${change.key}: ${value}`)
    case 'text':
      return diffLines(change.before, change.after)
    case 'markup':
      return diffLines(splitMarkup(change.before), splitMarkup(change.after))
  }
}

export function titleOf(change: Change): string {
  if (change.kind === 'style') {
    return isRule(change.node) ? rulePath(change.node).join(' { ') : 'element.style'
  }
  if (change.kind === 'attribute') return `Attribute ${change.name}`
  if (change.kind === 'storage') return change.key
  if (change.kind === 'text') return change.node.nodeType === 8 ? 'Comment' : 'Text'
  return change.after ? 'HTML' : 'Deleted'
}

export function groupLabel(group: Change['group']): string {
  return typeof group === 'string' ? group : labelOf(group)
}

const safe = (text: string) => text.replace(/\*\//g, '*\\/')

function styleBlock(change: StyleChange): string {
  const declarations = linesOf(change).map(({ type, text }) =>
    type === 'remove' ? `/* ${safe(text)} */` : text,
  )
  const path = isRule(change.node) ? rulePath(change.node) : [selectorOf(change.node)]
  return path.reduceRight(
    (inside, head) => `${head} {\n${inside.replace(/^(?=.)/gm, '  ')}\n}`,
    declarations.join('\n'),
  )
}

const SIGNS = { add: '+', remove: '-', same: ' ', gap: ' ' }

function comment(change: Change): string {
  const lines = linesOf(change).map(({ type, text }) => `${SIGNS[type]} ${text}`)
  const head = `${groupLabel(change.group)}: ${titleOf(change)}`
  return `/*\n${safe([head, ...lines].join('\n'))}\n*/`
}

/** Style changes as CSS rules, everything else as a diff inside a CSS comment. */
export function toCss(changes: readonly Change[]): string {
  return changes
    .map((change) => (change.kind === 'style' ? styleBlock(change) : comment(change)))
    .join('\n\n')
}
