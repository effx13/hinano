import { blend, contrastRatio, isLargeText, luminance, parseColor, toHex } from './color'
import type { Color } from './color'
import { selectorKind, splitTop } from './selectors'
import type { SelectorKind } from './selectors'
import { collectElements, collectSheets, mediaOf, walkRules } from './sheets'
import type { Root, SheetKind } from './sheets'

/** Elements that share a value, such as a color. */
export interface Bucket {
  label: string
  elements: Element[]
  /** What each element declares, in the order of `elements`. */
  details?: string[]
}

/** Text whose contrast is too low for WCAG AAA, and maybe AA. */
export interface ContrastIssue extends Bucket {
  text: string
  background: string
  ratio: number
  /** Whether it passes WCAG AA. */
  aa: boolean
}

/** How one font family is used. */
export interface FontUse {
  family: string
  sizes: Bucket[]
  weights: Bucket[]
  lineHeights: Bucket[]
}

/** A media query and how many `@media` blocks or stylesheets use it. */
export interface MediaUse {
  query: string
  count: number
  /** Names of the stylesheets it appears in. */
  sources: string[]
  /** Whether it matched when the overview was captured. */
  matches: boolean
}

/** Everything an overview shows. */
export interface Overview {
  summary: Array<[string, number]>
  colors: Array<{ title: string; buckets: Bucket[] }>
  contrast: ContrastIssue[]
  /** Text elements whose background could not be determined. */
  contrastSkipped: number
  fonts: FontUse[]
  unused: Bucket[]
  media: MediaUse[]
  /** Cross-origin stylesheets the browser does not let the page read. */
  unreadable: string[]
}

/** Progress of {@link scanOverview}, updated while it runs. */
export interface Progress {
  done: number
  total: number
}

type Tally = Map<string, Bucket>

function count(tally: Tally, label: string, element: Element, detail?: string) {
  let bucket = tally.get(label)
  if (!bucket) tally.set(label, (bucket = { label, elements: [] }))
  const { elements } = bucket
  if (elements[elements.length - 1] === element) return
  elements.push(element)
  if (detail) (bucket.details ??= []).push(detail)
}

const list = (tally: Tally) =>
  Array.from(tally.values()).sort((a, b) => b.elements.length - a.elements.length)

const SHAPES = /^(?:path|circle|ellipse|rect|polygon|polyline|text|tspan|textPath)$/

const REPLACED =
  /^(?:img|video|audio|canvas|iframe|embed|object|svg|math|input|select|textarea|button|progress|meter)$/

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const

const isFlex = (display: string) => /flex|grid/.test(display)

/** The computed values {@link unusedDeclarations} looks at. */
export type DeclarationStyle = Pick<
  CSSStyleDeclaration,
  | 'display'
  | 'position'
  | 'top'
  | 'right'
  | 'bottom'
  | 'left'
  | 'width'
  | 'height'
  | 'verticalAlign'
  | 'zIndex'
  | 'flexGrow'
  | 'flexBasis'
  | 'rowGap'
  | 'columnGap'
  | 'columnCount'
  | 'columnWidth'
>

/**
 * Finds declarations that have no effect on an element.
 *
 * @param style - The element's computed style.
 * @param parent - Its parent's computed `display`, or an empty string at the top.
 * @param name - Its tag name in lower case.
 * @returns Pairs of a reason and the declarations.
 */
export function unusedDeclarations(
  style: DeclarationStyle,
  parent: string,
  name: string,
): Array<[string, string]> {
  const found: Array<[string, string]> = []
  const { display } = style
  const add = (reason: string, ...values: Array<[string, string, string]>) => {
    const text = values
      .filter(([, value, initial]) => value && value !== initial)
      .map(([property, value]) => `${property}: ${value}`)
      .join('; ')
    if (text) found.push([reason, text])
  }

  if (style.position === 'static') {
    add(
      'Offset on a static element',
      ['top', style.top, 'auto'],
      ['right', style.right, 'auto'],
      ['bottom', style.bottom, 'auto'],
      ['left', style.left, 'auto'],
    )
    if (parent && !isFlex(parent) && parent !== 'contents')
      add('z-index on a static element', ['z-index', style.zIndex, 'auto'])
  }
  if (display === 'inline' && !REPLACED.test(name))
    add(
      'Width or height on an inline element',
      ['width', style.width, 'auto'],
      ['height', style.height, 'auto'],
    )
  if (display && !/^(?:inline|table|ruby|contents|none)/.test(display))
    add('vertical-align on a block element', ['vertical-align', style.verticalAlign, 'baseline'])
  if (parent && !/flex|contents/.test(parent))
    add(
      'Flex item property outside a flex container',
      ['flex-grow', style.flexGrow, '0'],
      ['flex-basis', style.flexBasis, 'auto'],
    )
  const columns = [style.columnCount, style.columnWidth].some((item) => item && item !== 'auto')
  if (display && !isFlex(display) && !columns && display !== 'contents')
    add(
      'gap outside a flex, grid or column container',
      ['row-gap', style.rowGap, 'normal'],
      ['column-gap', style.columnGap, 'normal'],
    )
  return found
}

function flatParent(element: Element): Element | null {
  if (element.assignedSlot) return element.assignedSlot
  const parent = element.parentNode
  if (!parent) return null
  return parent.nodeType === 1 ? (parent as Element) : ((parent as ShadowRoot).host ?? null)
}

function hasOwnText(element: Element): boolean {
  const { localName } = element
  if (localName === 'input' || localName === 'textarea') {
    const input = element as HTMLInputElement
    return !/^(?:checkbox|radio|range|color|image|file|hidden)$/.test(input.type) && !!input.value
  }
  if (localName === 'select') return true
  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 3 && node.nodeValue!.trim()) return true
  }
  return false
}

interface Layer {
  /** Undefined when the layer makes the backdrop impossible to tell. */
  color?: Color
  clips: boolean
  flat: boolean
}

const none = (value: string | undefined) => !value || value === 'none' || value === 'normal'

function readLayer(element: Element): Layer {
  const style = getComputedStyle(element)
  const plain =
    none(style.backgroundImage) && !/text/.test(style.getPropertyValue('background-clip'))
  return {
    color: plain ? parseColor(style.backgroundColor) : undefined,
    clips: style.overflowX !== 'visible' || style.overflowY !== 'visible',
    flat:
      (!style.opacity || style.opacity === '1') &&
      none(style.filter) &&
      none(style.mixBlendMode) &&
      none(style.getPropertyValue('backdrop-filter')),
  }
}

function pageColor(doc: Document): Color | undefined {
  const scheme = getComputedStyle(doc.documentElement).getPropertyValue('color-scheme')
  const dark = /dark/.test(scheme)
  const light = /light/.test(scheme)
  if (dark && (!light || matchMedia('(prefers-color-scheme: dark)').matches)) return undefined
  return { r: 255, g: 255, b: 255, a: 1 }
}

function contains(outer: DOMRect, inner: DOMRect): boolean {
  return (
    outer.left <= inner.left + 1 &&
    outer.top <= inner.top + 1 &&
    outer.right >= inner.right - 1 &&
    outer.bottom >= inner.bottom - 1
  )
}

function backdropOf(
  element: Element,
  box: DOMRect,
  page: Color | undefined,
  layers: Map<Element, Layer>,
): Color | undefined {
  const stack: Color[] = []
  let opaque = false
  for (let node: Element | null = element; node; node = flatParent(node)) {
    let layer = layers.get(node)
    if (!layer) layers.set(node, (layer = readLayer(node)))
    if (!layer.flat) return undefined
    if (opaque) continue
    if (!layer.color) return undefined
    if (!layer.color.a) continue
    const everywhere = layer.clips || /^(?:html|body)$/.test(node.localName)
    if (!everywhere && !contains(node.getBoundingClientRect(), box)) return undefined
    stack.push(layer.color)
    opaque = layer.color.a === 1
  }
  if (!opaque) {
    if (!page) return undefined
    stack.push(page)
  }
  return stack.reduceRight((bottom, top) => blend(top, bottom))
}

/**
 * Captures an overview of the page's CSS. Run it with {@link runSliced} so a large page does
 * not freeze.
 *
 * @param doc - The page's document. Open shadow roots are included; hinano is left out.
 * @param progress - Updated while it runs, for a progress bar.
 */
export function* scanOverview(doc: Document, progress: Progress): Generator<void, Overview> {
  const roots: Root[] = []
  const elements = yield* collectElements(doc, roots)
  progress.total = elements.length

  const sheets = collectSheets(roots)
  const selectors = new Map<string, SelectorKind>()
  const queries = new Map<string, { count: number; sources: Set<string> }>()
  let rules = 0
  for (const { rules: own, sheet, name } of sheets) {
    const addQuery = (query: string) => {
      const entry = queries.get(query) ?? { count: 0, sources: new Set() }
      entry.count++
      entry.sources.add(name)
      queries.set(query, entry)
    }
    mediaOf(sheet.media).forEach(addQuery)
    for (const item of walkRules(own ?? [])) {
      if ('query' in item) addQuery(item.query)
      else if (!item.rule.bare) {
        rules++
        splitTop(item.rule.selector, ',').forEach((part) => selectors.set(part, selectorKind(part)))
      }
      yield
    }
  }

  const background: Tally = new Map()
  const text: Tally = new Map()
  const fill: Tally = new Map()
  const border: Tally = new Map()
  const unused: Tally = new Map()
  const contrast: Tally = new Map()
  const issues = new Map<string, Omit<ContrastIssue, keyof Bucket>>()
  const fonts = new Map<string, { sizes: Tally; weights: Tally; heights: Tally; uses: number }>()
  const layers = new Map<Element, Layer>()
  const brightness = new Map<string, number>()
  const colorName = (value: string): string | undefined => {
    const color = parseColor(value)
    if (!color || !color.a) return undefined
    const name = toHex(color)
    brightness.set(name, luminance(color))
    return name
  }
  const byLuminance = (tally: Tally) =>
    Array.from(tally.values()).sort((a, b) => brightness.get(b.label)! - brightness.get(a.label)!)
  const page = pageColor(doc)
  let styled = 0
  let contrastSkipped = 0

  for (const element of elements) {
    progress.done++
    yield
    if (element.hasAttribute('style')) styled++
    if (!element.isConnected || !element.getClientRects().length) continue
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    const visible = style.visibility !== 'hidden' && style.visibility !== 'collapse'

    if (visible && box.width > 0 && box.height > 0) {
      const color = colorName(style.backgroundColor)
      if (color) count(background, color, element)
      const lines = new Set<string>()
      SIDES.forEach((side) => {
        if (none(style[`border${side}Style`]) || !parseFloat(style[`border${side}Width`])) return
        const value = colorName(style[`border${side}Color`])
        if (value) lines.add(value)
      })
      lines.forEach((value) => count(border, value, element))
    }
    if (visible && SHAPES.test(element.localName) && style.fill) {
      const color = colorName(style.fill)
      if (color) count(fill, color, element)
    }
    if ((element as SVGElement).ownerSVGElement) continue

    const parent = flatParent(element)
    const around = parent ? getComputedStyle(parent).display : ''
    unusedDeclarations(style, around, element.localName).forEach(([reason, detail]) =>
      count(unused, reason, element, detail),
    )

    if (!visible || !hasOwnText(element)) continue
    const family = style.fontFamily.replace(/"/g, '')
    let font = fonts.get(family)
    if (!font) {
      font = { sizes: new Map(), weights: new Map(), heights: new Map(), uses: 0 }
      fonts.set(family, font)
    }
    font.uses++
    count(font.sizes, style.fontSize, element)
    count(font.weights, style.fontWeight, element)
    count(font.heights, style.lineHeight, element)

    const ink = style.getPropertyValue('-webkit-text-fill-color') || style.color
    const color = parseColor(ink)
    if (color && !color.a) continue
    const name = colorName(ink)
    if (name) count(text, name, element)
    if (element.matches(':disabled') || box.width <= 1 || box.height <= 1) continue
    const behind = color && backdropOf(element, box, page, layers)
    if (!color || !behind) {
      contrastSkipped++
      continue
    }
    const front = blend(color, behind)
    const ratio = contrastRatio(front, behind)
    const large = isLargeText(parseFloat(style.fontSize), Number(style.fontWeight))
    if (ratio >= (large ? 4.5 : 7)) continue
    const label = `${toHex(front)} on ${toHex(behind)}${large ? ', large text' : ''}`
    issues.set(label, {
      text: toHex(front),
      background: toHex(behind),
      ratio,
      aa: ratio >= (large ? 3 : 4.5),
    })
    count(contrast, label, element)
  }

  const selectorCount = (kind: SelectorKind) =>
    Array.from(selectors.values()).filter((item) => item === kind).length
  const sheetCount = (kind: SheetKind) => sheets.filter((item) => item.kind === kind).length
  return {
    summary: [
      ['Elements', elements.length],
      ['External stylesheets', sheetCount('external')],
      ['Inline style elements', sheetCount('inline')],
      ['Constructed stylesheets', sheetCount('adopted')],
      ['Style attributes', styled],
      ['Style rules', rules],
      ['Media queries', Array.from(queries.values()).reduce((sum, item) => sum + item.count, 0)],
      ['Type selectors', selectorCount('type')],
      ['ID selectors', selectorCount('id')],
      ['Class selectors', selectorCount('class')],
      ['Universal selectors', selectorCount('universal')],
      ['Attribute selectors', selectorCount('attribute')],
      ['Non-simple selectors', selectorCount('complex')],
    ],
    colors: [
      { title: 'Background colors', buckets: byLuminance(background) },
      { title: 'Text colors', buckets: byLuminance(text) },
      { title: 'Fill colors', buckets: byLuminance(fill) },
      { title: 'Border colors', buckets: byLuminance(border) },
    ],
    contrast: list(contrast)
      .map((bucket) => Object.assign(bucket, issues.get(bucket.label)!))
      .sort((a, b) => a.ratio - b.ratio),
    contrastSkipped,
    fonts: Array.from(fonts)
      .sort(([, a], [, b]) => b.uses - a.uses)
      .map(([family, font]) => ({
        family,
        sizes: list(font.sizes),
        weights: list(font.weights),
        lineHeights: list(font.heights),
      })),
    unused: list(unused),
    media: Array.from(queries, ([query, use]) => ({
      query,
      count: use.count,
      sources: Array.from(use.sources),
      matches: matchMedia(query).matches,
    })).sort((a, b) => b.count - a.count),
    unreadable: sheets.filter((item) => !item.rules).map((item) => item.url ?? item.name),
  }
}
