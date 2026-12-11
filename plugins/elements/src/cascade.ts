import type { CSSProperty } from '@hinano/protocol'

export interface Block {
  properties: CSSProperty[]
  /** Steps up from the selected node to the one the declarations belong to. */
  level: number
  /** Position of the cascade layer, `0` for the one that wins. Absent for inline styles. */
  layer?: number
  /** Pseudo-element the declarations style. */
  pseudo?: string
}

export interface Winner {
  property: CSSProperty
  block: Block
}

const INHERITED =
  /^(--|color$|cursor|direction|fill|font|hyphens|letter|line-[bh]|list|overflow-w|pointer|quotes|stroke|tab|text-(?!deco|over|box)|visib|white|word|writing)/

export function isInherited(name: string): boolean {
  return INHERITED.test(name)
}

export function isValid({ name, value }: CSSProperty): boolean {
  return !value || name.startsWith('--') || globalThis.CSS?.supports?.(name, value) !== false
}

/**
 * Finds the declaration that wins for each longhand property.
 *
 * @param blocks - Inline style first, then rules from most to least specific, then the same for
 * each ancestor.
 * @returns The winning declarations by longhand name, prefixed with the pseudo-element if any.
 */
export function findWinners(
  blocks: Block[],
  longhands: (property: CSSProperty) => string[],
): Map<string, Winner> {
  const winners = new Map<string, Winner>()
  for (const block of blocks) {
    for (const property of block.properties.slice().reverse()) {
      if (property.disabled || !isValid(property)) continue
      if (block.level && !isInherited(property.name)) continue
      for (const name of longhands(property)) {
        const key = (block.pseudo ?? '') + name
        const current = winners.get(key)
        const rival = current?.block
        const wins =
          !current ||
          (property.important &&
            rival!.level === block.level &&
            (!current.property.important ||
              (rival!.layer !== undefined && rival!.layer < block.layer!)))
        if (wins) winners.set(key, { property, block })
      }
    }
  }
  return winners
}

/** Declarations in a block that lose to another one. */
export function isOverridden(
  winners: Map<string, Winner>,
  block: Block,
  property: CSSProperty,
): boolean {
  if (property.disabled || !isValid(property)) return false
  for (const winner of winners.values()) {
    if (winner.property === property && winner.block === block) return false
  }
  return true
}

/** Longhand properties a declaration sets, such as `margin-top` for `margin`. */
export function longhandsOf({ name, value }: CSSProperty): string[] {
  if (name.startsWith('--')) return [name]
  const { style } = document.createElement('div')
  style.setProperty(name, value)
  return style.length ? Array.from(style) : [name]
}
