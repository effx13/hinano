import { isOwn, matches, probesOf, splitTop } from './selectors'
import type { Probe } from './selectors'
import { collectElements, collectSheets, walkRules } from './sheets'
import type { Root, RuleInfo, SheetInfo } from './sheets'
import { runSliced } from './slice'

/** A style rule and whether anything on the page used it while recording. */
export interface CoverageRule {
  selector: string
  declarations: string
  /** Enclosing at-rules and parent selectors, outermost first. */
  conditions: string[]
  /** Whether these are declarations written between a parent's nested rules. */
  bare?: boolean
  bytes: number
  used: boolean
}

/** The rules of one stylesheet. */
export interface CoverageSheet {
  readonly name: string
  readonly url?: string
  /** `false` for a cross-origin stylesheet whose rules the browser hides. */
  readonly readable: boolean
  readonly rules: readonly CoverageRule[]
  /** Size of all rules, in bytes of their normalized text. */
  readonly total: number
  /** Size of the rules used so far. */
  readonly used: number
}

interface Entry extends CoverageRule {
  probes: Probe[]
  media: string[]
  supported: boolean
}

interface SheetRecord {
  name: string
  url?: string
  readable: boolean
  rules: Entry[]
  total: number
  used: number
  info: SheetInfo
  length: number
  keys: Set<string>
}

/** Records which style rules a page uses. */
export interface Coverage {
  /** Forgets earlier results and starts recording. */
  start(): void
  /** Checks one last time and stops. Resolves when the results are final. */
  stop(): Promise<void>
  /** Forgets the results, and keeps recording if it was. */
  clear(): void
  recording(): boolean
  sheets(): readonly CoverageSheet[]
  /** Stops at once and removes every observer. */
  dispose(): void
}

const OBSERVE: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  characterData: true,
}

// Animations rewrite style attributes all the time, and almost no selector looks at them.
const matters = ({ target, attributeName }: MutationRecord) =>
  attributeName !== 'style' && (target.nodeType !== 1 || !isOwn(target as Element))

/**
 * Formats rules as CSS, inside the at-rules and parent rules they came from.
 *
 * @param rules - Rules in stylesheet order. Neighbors in the same at-rule share one block.
 */
export function rulesToCss(rules: readonly CoverageRule[]): string {
  const lines: string[] = []
  let open: string[] = []
  const line = (depth: number, text: string) => lines.push('  '.repeat(depth) + text)
  const move = (to: string[]) => {
    let shared = 0
    while (shared < open.length && open[shared] === to[shared]) shared++
    for (let depth = open.length; depth-- > shared;) line(depth, '}')
    for (let depth = shared; depth < to.length; depth++) line(depth, `${to[depth]} {`)
    open = to
  }
  rules.forEach(({ conditions, selector, declarations, bare }) => {
    move(conditions)
    const depth = conditions.length
    if (!bare) line(depth, `${selector} {`)
    splitTop(declarations, ';').forEach((item) => line(bare ? depth : depth + 1, `${item};`))
    if (!bare) line(depth, '}')
  })
  move([])
  return lines.join('\n')
}

/**
 * Creates a CSS coverage recorder, like Chrome's Coverage tool for stylesheets.
 *
 * While it records, a rule becomes used once its selector matches an element and its media
 * queries match. Pseudo-classes such as `:hover` and pseudo-elements are ignored, so
 * `a:hover` counts as used when there is an `a`. Results accumulate as the page changes.
 *
 * @param doc - The page's document. Its open shadow roots are included.
 * @param onUpdate - Called after each check and when the state changes.
 *
 * @remarks
 * The page is checked after DOM changes, in short slices, so a class that is gone again
 * before the check runs may be missed.
 *
 * @example
 * const coverage = createCoverage(document, () => console.log(coverage.sheets()))
 * coverage.start()
 */
export function createCoverage(doc: Document, onUpdate: () => void): Coverage {
  const encoder = new TextEncoder()
  let records = new Map<object, SheetRecord>()
  let roots: Root[] = []
  let recording = false
  let stopping = false
  let dirty = false
  let token = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let poll: ReturnType<typeof setInterval> | undefined
  let running: Promise<void> | undefined
  let finished = 0
  let print = ''
  let observer: MutationObserver | undefined

  const fingerprint = () => {
    const parts: unknown[] = [
      innerWidth,
      innerHeight,
      matchMedia('(prefers-color-scheme: dark)').matches,
    ]
    collectSheets(roots).forEach(({ sheet, rules }) =>
      parts.push(rules ? rules.length : 'x', sheet.disabled),
    )
    return parts.join()
  }

  const addRule = (record: SheetRecord, rule: RuleInfo, counts: Map<string, number>) => {
    const { selector, declarations, conditions, bare, media, supported } = rule
    const text = bare ? declarations : `${selector} { ${declarations} }`
    const base = `${conditions.join('|')}|${text}`
    const count = counts.get(base) ?? 0
    counts.set(base, count + 1)
    const key = `${base}|${count}`
    if (record.keys.has(key)) return
    record.keys.add(key)
    const bytes = encoder.encode(text).length
    record.total += bytes
    record.rules.push({
      selector,
      declarations,
      conditions,
      bare,
      bytes,
      used: false,
      probes: probesOf(rule.resolved, record.info.roots[0] !== doc),
      media,
      supported,
    })
  }

  function* read(info: SheetInfo): Generator<void, SheetRecord> {
    let record = records.get(info.owner)
    if (!record) {
      const { name, url } = info
      record = {
        name,
        url,
        readable: true,
        rules: [],
        total: 0,
        used: 0,
        info,
        length: -2,
        keys: new Set(),
      }
      records.set(info.owner, record)
    }
    const length = info.rules?.length ?? -1
    const same = record.info.sheet === info.sheet && record.length === length
    record.info = info
    record.length = length
    record.readable = !!info.rules || record.rules.length > 0
    if (!info.rules || same) return record
    const counts = new Map<string, number>()
    for (const item of walkRules(info.rules)) {
      if ('rule' in item) addRule(record, item.rule, counts)
      yield
    }
    return record
  }

  function* check(): Generator<void, void> {
    const found: Root[] = []
    yield* collectElements(doc, found)
    found.forEach((root) => {
      if (!roots.includes(root)) observer?.observe(root, OBSERVE)
    })
    roots = found
    const media = new Map<string, boolean>()
    const holds = (query: string) => {
      let result = media.get(query)
      if (result === undefined) media.set(query, (result = matchMedia(query).matches))
      return result
    }
    for (const info of collectSheets(roots)) {
      const record = yield* read(info)
      if (info.sheet.disabled || !info.media.every(holds)) continue
      for (const entry of record.rules) {
        if (entry.used || !entry.supported || !entry.media.every(holds)) continue
        if (info.roots.some((root) => entry.probes.some((probe) => matches(probe, root)))) {
          entry.used = true
          record.used += entry.bytes
        }
        yield
      }
    }
  }

  const pass = () => {
    dirty = false
    const mine = token
    print = fingerprint()
    const work = runSliced(check(), { budget: 6, idle: !stopping, cancelled: () => mine !== token })
    running = work
      .catch(() => undefined)
      .then(() => {
        if (mine !== token) return
        running = undefined
        finished = performance.now()
        onUpdate()
        if (dirty) schedule()
      })
    return running
  }

  const schedule = () => {
    dirty = true
    if (!recording || stopping || timer !== undefined || running) return
    timer = setTimeout(
      () => {
        timer = undefined
        void pass()
      },
      Math.max(0, 250 - (performance.now() - finished)),
    )
  }

  const halt = () => {
    token++
    recording = stopping = false
    running = undefined
    clearTimeout(timer)
    clearInterval(poll)
    timer = undefined
    observer?.disconnect()
    observer = undefined
  }

  const reset = () => {
    records = new Map()
    onUpdate()
  }

  const start = () => {
    halt()
    recording = true
    roots = [doc]
    observer = new MutationObserver((list) => {
      if (list.some(matters)) schedule()
    })
    observer.observe(doc, OBSERVE)
    // Catches what mutations do not show: insertRule() and media queries changing.
    poll = setInterval(() => {
      if (!doc.hidden && !running && fingerprint() !== print) schedule()
    }, 1000)
    reset()
    void pass()
  }

  return {
    start,
    async stop() {
      if (!recording || stopping) return
      stopping = true
      clearTimeout(timer)
      timer = undefined
      const mine = token
      await running
      if (mine === token) await pass()
      if (mine !== token) return
      halt()
      onUpdate()
    },
    clear() {
      if (recording) start()
      else reset()
    },
    recording: () => recording,
    sheets: () => Array.from(records.values()),
    dispose: halt,
  }
}
