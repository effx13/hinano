import { contains, inlineStyle, markup, parseStyle } from './dom'
import { isRuleGone, ownerOf, pageRoots, readRules, sheetLabel } from './sheets'
import type { StyledRule } from './sheets'

/** One declaration or value before and after the edits. `undefined` means it was not there. */
export interface Pair {
  before?: string
  after?: string
}

interface Base {
  /** What the change is listed under: an element, or the name of a stylesheet or storage area. */
  group: Element | string
}

export interface StyleChange extends Base {
  kind: 'style'
  /** The element of an inline style, or the rule of a stylesheet. */
  node: Element | StyledRule
  /** The `<style>` or `<link>` of the rule. */
  owner: Node | null
  properties: Map<string, Pair>
  hadAttribute: boolean
}

export interface AttributeChange extends Base, Pair {
  kind: 'attribute'
  node: Element
  name: string
}

export interface TextChange extends Base {
  kind: 'text'
  node: Node
  before: string
  after: string
}

export interface MarkupChange extends Base {
  kind: 'markup'
  original: Node
  inserted: Node[]
  parent: Node
  previous: Node | null
  next: Node | null
  before: string
  after: string
}

export interface StorageChange extends Base, Pair {
  kind: 'storage'
  storage: Storage
  key: string
}

export type Change = StyleChange | AttributeChange | TextChange | MarkupChange | StorageChange

export interface Journal {
  list(): readonly Change[]
  subscribe(listener: () => void): () => void
  /** Runs an edit of a node and records what it changed. The edit has to be synchronous. */
  editNode<T>(node: Node, run: () => T): T
  /** Runs an edit of stylesheet rules or inline styles and records what it changed. */
  editStyles<T>(doc: Document, run: () => Promise<T>): Promise<T>
  /** Runs an edit of a storage area and records what it changed. */
  editStorage<T>(group: string, storage: Storage, run: () => T): T
  /**
   * Undoes a change and drops it. When its node has left the page, it is only dropped.
   *
   * @returns Whether it worked. A change that could not be undone stays listed.
   */
  revert(change: Change): boolean
  /** Undoes every change, and returns whether all of them worked. */
  revertAll(): boolean
}

function attributesOf(element: Element): Map<string, string> {
  const result = new Map<string, string>()
  const styled = inlineStyle(element)
  for (const { name, value } of Array.from(element.attributes)) {
    if (!styled || name !== 'style') result.set(name, value)
  }
  return result
}

function entriesOf(storage: Storage): Map<string, string> {
  const result = new Map<string, string>()
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)!
    result.set(key, storage.getItem(key)!)
  }
  return result
}

function compare(before: Map<string, string>, after: Map<string, string>): Map<string, Pair> {
  const result = new Map<string, Pair>()
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const pair = { before: before.get(key), after: after.get(key) }
    if (pair.before !== pair.after) result.set(key, pair)
  }
  return result
}

function merge(change: Pair, after: string | undefined): boolean {
  change.after = after
  return change.before === after
}

function groupOf(node: Node): Element | string {
  if (node.nodeType === 1) return node as Element
  return node.parentElement ?? (node.parentNode as Partial<ShadowRoot> | null)?.host ?? 'document'
}

/** Whether a style change is of a stylesheet rule, not of an element. */
export const isRule = (node: Element | StyledRule): node is StyledRule => 'parentStyleSheet' in node

/** Whether the node a change applies to has left the page. */
export function isGone(change: Change): boolean {
  if (change.kind === 'storage') return false
  if (change.kind === 'style' && isRule(change.node)) return isRuleGone(change.node, change.owner)
  if (change.kind !== 'markup') return !(change.node as Node).isConnected
  if (!change.parent.isConnected) return true
  return change.inserted.length > 0 && !change.inserted.some((node) => node.isConnected)
}

// Only the HTML parser accepts some names, such as `@click`.
function restoreAttribute(element: Element, name: string, value: string): void {
  try {
    element.setAttribute(name, value)
  } catch {
    const template = element.ownerDocument.createElement('template')
    template.innerHTML = `<p ${name}></p>`
    const attribute = template.content.firstElementChild!.attributes[0]!.cloneNode() as Attr
    attribute.value = value
    element.setAttributeNode(attribute)
  }
}

function undoStyle(change: StyleChange): void {
  const { node } = change
  const style = isRule(node) ? node.style : inlineStyle(node)!
  // Removals come first, so that dropping a shorthand does not clear restored longhands.
  for (const [name, { before }] of change.properties) {
    if (before === undefined) style.removeProperty(name)
  }
  for (const [name, { before }] of change.properties) {
    if (before === undefined) continue
    const value = before.replace(/\s*!\s*important$/i, '')
    style.setProperty(name, value, value === before ? '' : 'important')
  }
  if (!isRule(node) && !change.hadAttribute && !style.cssText) node.removeAttribute('style')
}

/** Keeps the net difference between the page and what it was before the user's edits. */
export function createJournal(): Journal {
  let changes: Change[] = []
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  const add = (change: Change) => {
    changes = [...changes, change]
  }
  const drop = (change: Change) => {
    changes = changes.filter((item) => item !== change)
  }
  const find = <K extends Change['kind']>(
    kind: K,
    test: (change: Extract<Change, { kind: K }>) => boolean,
  ) =>
    changes.find((item) => item.kind === kind && test(item as never)) as
      | Extract<Change, { kind: K }>
      | undefined

  const recordStyle = (
    node: StyleChange['node'],
    before: string,
    after: string,
    hadAttribute: boolean,
  ) => {
    if (before === after) return
    const properties = compare(parseStyle(before), parseStyle(after))
    if (!properties.size) return
    const existing = find('style', (change) => change.node === node)
    if (!existing) {
      const group = isRule(node) ? sheetLabel(node.parentStyleSheet) : node
      const owner = isRule(node) ? ownerOf(node) : null
      add({ kind: 'style', group, node, owner, properties, hadAttribute })
      return
    }
    for (const [name, pair] of properties) {
      const current = existing.properties.get(name)
      if (!current) existing.properties.set(name, pair)
      else if (merge(current, pair.after)) existing.properties.delete(name)
    }
    if (!existing.properties.size) drop(existing)
  }

  const recordAttribute = (node: Element, name: string, pair: Pair) => {
    const existing = find('attribute', (change) => change.node === node && change.name === name)
    if (!existing) add({ kind: 'attribute', group: node, node, name, ...pair })
    else if (merge(existing, pair.after)) drop(existing)
  }

  const recordText = (node: Node, before: string, after: string) => {
    if (before === after) return
    const existing = find('text', (change) => change.node === node)
    if (!existing) add({ kind: 'text', group: groupOf(node), node, before, after })
    else if (merge(existing, after)) drop(existing)
  }

  // A node inside markup the user already replaced has no original state of its own.
  const coverOf = (node: Node) =>
    find('markup', (change) => change.inserted.some((item) => contains(item, node)))

  const refresh = (change: MarkupChange) => {
    change.after = change.inserted.map(markup).join('')
    if (change.after === change.before) drop(change)
  }

  const recordReplaced = (
    node: Node,
    group: Element | string,
    place: Pick<MarkupChange, 'parent' | 'previous' | 'next'>,
    inserted: Node[],
    cover: MarkupChange | undefined,
  ) => {
    if (cover) {
      const index = cover.inserted.indexOf(node)
      if (index >= 0) cover.inserted.splice(index, 1, ...inserted)
      refresh(cover)
      return
    }
    // Earlier edits inside the detached original are undone, so it is the page's own version.
    for (const change of changes.slice().reverse()) {
      if (change.kind === 'storage') continue
      if (contains(node, change.kind === 'markup' ? change.parent : (change.node as Node))) {
        try {
          undo(change)
        } catch {}
        drop(change)
      }
    }
    const before = markup(node)
    const after = inserted.map(markup).join('')
    if (before !== after) {
      add({ kind: 'markup', group, original: node, inserted, ...place, before, after })
    }
  }

  // The next sibling may itself have been replaced since; undefined means its place is unknown.
  const anchorOf = (
    node: Node | null,
    parent: Node,
    seen = new Set<Node>(),
  ): Node | null | undefined => {
    if (!node) return null
    if (node.parentNode === parent) return node
    if (seen.has(node)) return undefined
    seen.add(node)
    const replaced = find('markup', (change) => change.original === node)
    if (!replaced) return undefined
    const first = replaced.inserted.find((item) => item.parentNode === parent)
    return first ?? anchorOf(replaced.next, parent, seen)
  }

  function undoMarkup(change: MarkupChange): void {
    const { parent, original, previous, inserted } = change
    const live = inserted.filter((node) => contains(parent, node))
    if (inserted.length && !live.length) return
    const anchor = live[0] ?? anchorOf(change.next, parent)
    if (anchor) anchor.parentNode!.insertBefore(original, anchor)
    else if (anchor === undefined && previous?.parentNode === parent) {
      parent.insertBefore(original, previous.nextSibling)
    } else parent.appendChild(original)
    live.forEach((node) => node.parentNode?.removeChild(node))
  }

  function undo(change: Change): void {
    if (change.kind === 'style') undoStyle(change)
    else if (change.kind === 'markup') undoMarkup(change)
    else if (change.kind === 'text') change.node.nodeValue = change.before
    else if (change.kind === 'attribute') {
      if (change.before === undefined) change.node.removeAttribute(change.name)
      else restoreAttribute(change.node, change.name, change.before)
    } else if (change.before === undefined) change.storage.removeItem(change.key)
    else change.storage.setItem(change.key, change.before)
  }

  const revert = (change: Change) => {
    if (!changes.includes(change)) return true
    try {
      if (!isGone(change)) undo(change)
    } catch {
      return false
    }
    drop(change)
    return true
  }

  return {
    list: () => changes,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    editNode(node, run) {
      const parent = node.parentNode
      const place = { previous: node.previousSibling, next: node.nextSibling }
      const siblings = new Set(parent ? Array.from(parent.childNodes) : [])
      const group = groupOf(node)
      const cover = coverOf(node)
      const element = node.nodeType === 1 ? (node as Element) : undefined
      const attributes = element && attributesOf(element)
      const style = element && inlineStyle(element)?.cssText
      const hadStyle = !!element?.hasAttribute('style')
      const text = node.nodeValue ?? ''

      const result = run()

      if (parent && node.parentNode !== parent) {
        const inserted = Array.from(parent.childNodes).filter((child) => !siblings.has(child))
        recordReplaced(node, group, { parent, ...place }, inserted, cover)
      } else if (cover) {
        refresh(cover)
      } else if (element) {
        const styled = inlineStyle(element)?.cssText
        if (style !== undefined && styled !== undefined) {
          recordStyle(element, style, styled, hadStyle)
        }
        for (const [name, pair] of compare(attributes!, attributesOf(element))) {
          recordAttribute(element, name, pair)
        }
      } else {
        recordText(node, text, node.nodeValue ?? '')
      }
      notify()
      return result
    },

    async editStyles(doc, run) {
      const roots = pageRoots(doc)
      const rules = readRules(roots)
      const scratch = doc.createElement('span').style
      const inline = new Map<Element, string | null>()
      const observer = new MutationObserver(() => {})
      const options = { attributeFilter: ['style'], attributeOldValue: true, subtree: true }
      roots.forEach((root) => observer.observe(root, options))
      const pending = run()
      for (const { target, oldValue } of observer.takeRecords()) {
        if (!inline.has(target as Element)) inline.set(target as Element, oldValue)
      }
      observer.disconnect()
      const result = await pending
      for (const [element, before] of inline) {
        const cover = coverOf(element)
        if (cover) refresh(cover)
        else {
          scratch.cssText = before ?? ''
          recordStyle(element, scratch.cssText, inlineStyle(element)!.cssText, before !== null)
        }
      }
      for (const [rule, before] of rules) recordStyle(rule, before, rule.style.cssText, true)
      notify()
      return result
    },

    editStorage(group, storage, run) {
      const before = entriesOf(storage)
      const result = run()
      for (const [key, pair] of compare(before, entriesOf(storage))) {
        const existing = find('storage', (change) => change.group === group && change.key === key)
        if (!existing) add({ kind: 'storage', group, storage, key, ...pair })
        else if (merge(existing, pair.after)) drop(existing)
      }
      notify()
      return result
    },

    revert(change) {
      const done = revert(change)
      notify()
      return done
    },
    revertAll() {
      const done = changes
        .slice()
        .reverse()
        .map((change) => revert(change))
      notify()
      return !done.includes(false)
    },
  }
}
