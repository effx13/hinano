import type { JSX } from 'solid-js'
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount } from 'solid-js'

export type CodeLanguage = 'js' | 'css' | 'html' | 'json' | 'text'

/** Token spans as parallel arrays of offsets and kinds, so large files stay cheap. */
export interface Tokens {
  starts: Uint32Array
  ends: Uint32Array
  kinds: Uint8Array
  count: number
}

const KIND_CLASS = [
  '',
  'hl-comment',
  'hl-string',
  'hl-num',
  'hl-keyword',
  'hl-tag',
  'hl-attr',
  'hl-prop',
]

const COMMENT = 1
const STRING = 2
const NUMBER = 3
const KEYWORD = 4
const TAG = 5
const ATTR = 6
const PROP = 7

const JS_KEYWORDS =
  'async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|of|return|static|super|switch|this|throw|true|try|typeof|undefined|var|void|while|with|yield'

const GRAMMARS: Record<Exclude<CodeLanguage, 'text'>, { pattern: RegExp; kinds: number[] }> = {
  js: {
    pattern: new RegExp(
      [
        String.raw`(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*)`,
        String.raw`("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|` +
          '`' +
          String.raw`(?:[^` +
          '`' +
          String.raw`\\]|\\[\s\S])*` +
          '`?)',
        String.raw`(\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?)\b)`,
        String.raw`\b(${JS_KEYWORDS})\b`,
      ].join('|'),
      'g',
    ),
    kinds: [COMMENT, STRING, NUMBER, KEYWORD],
  },
  json: {
    pattern:
      /("(?:[^"\\\n]|\\.)*")(?=\s*:)|("(?:[^"\\\n]|\\.)*")|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|\b(true|false|null)\b/g,
    kinds: [PROP, STRING, NUMBER, KEYWORD],
  },
  css: {
    pattern:
      /(\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(@[\w-]+)|([\w-]+)(?=\s*:[^;{}]*[;}])|(#[\da-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:%|[a-zA-Z]+)?)/g,
    kinds: [COMMENT, STRING, KEYWORD, PROP, NUMBER],
  },
  html: {
    pattern: /(<!--[\s\S]*?(?:-->|$))|(<\/?[\w:-]+|\/?>)|(\s[\w:@.-]+)(?==)|("[^"\n]*"|'[^'\n]*')/g,
    kinds: [COMMENT, TAG, ATTR, STRING],
  },
}

/** Picks a language from a file name or MIME type. */
export function codeLanguage(url: string, mimeType = ''): CodeLanguage {
  const path = url.split(/[?#]/)[0]!.toLowerCase()
  if (/json/.test(mimeType) || /\.(json|map)$/.test(path)) return 'json'
  if (/css/.test(mimeType) || /\.css$/.test(path)) return 'css'
  if (/html/.test(mimeType) || /\.html?$/.test(path)) return 'html'
  if (/javascript|ecmascript|module/.test(mimeType) || /\.(m?js|cjs|jsx|ts|tsx)$/.test(path))
    return 'js'
  return 'text'
}

/** Splits code into highlight tokens. Unknown languages produce no tokens. */
export function tokenize(code: string, language: CodeLanguage): Tokens {
  const grammar = language === 'text' ? undefined : GRAMMARS[language]
  let capacity = 256
  let starts = new Uint32Array(capacity)
  let ends = new Uint32Array(capacity)
  let kinds = new Uint8Array(capacity)
  let count = 0

  if (grammar) {
    const pattern = new RegExp(grammar.pattern.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(code))) {
      if (!match[0]) {
        pattern.lastIndex++
        continue
      }
      const group = match.findIndex((value, index) => index > 0 && value !== undefined)
      if (group < 1) continue

      const text = match[group]!
      const start = match.index + match[0].indexOf(text)
      if (count === capacity) {
        capacity *= 2
        const grow = <T extends Uint32Array | Uint8Array>(array: T, next: T) => (
          next.set(array),
          next
        )
        starts = grow(starts, new Uint32Array(capacity))
        ends = grow(ends, new Uint32Array(capacity))
        kinds = grow(kinds, new Uint8Array(capacity))
      }
      starts[count] = start
      ends[count] = start + text.length
      kinds[count] = grammar.kinds[group - 1]!
      count++
    }
  }

  return { starts, ends, kinds, count }
}

/** Offsets where each line starts. */
export function lineStarts(code: string): Uint32Array {
  let lines = 1
  for (let index = code.indexOf('\n'); index >= 0; index = code.indexOf('\n', index + 1)) lines++
  const starts = new Uint32Array(lines)
  let line = 1
  for (let index = code.indexOf('\n'); index >= 0; index = code.indexOf('\n', index + 1)) {
    starts[line++] = index + 1
  }
  return starts
}

/** Index of the line that contains `offset`. */
export function lineAt(starts: Uint32Array, offset: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (starts[middle]! <= offset) low = middle
    else high = middle - 1
  }
  return low
}

function firstEndingAfter(ends: ArrayLike<number>, count: number, offset: number): number {
  let low = 0
  let high = count
  while (low < high) {
    const middle = (low + high) >> 1
    if (ends[middle]! <= offset) low = middle + 1
    else high = middle
  }
  return low
}

export interface Segment {
  text: string
  className: string
}

/**
 * Highlighted pieces of the code between `from` and `to`, with search hits marked.
 * `matches` holds sorted start offsets of hits of length `matchLength`.
 */
export function segments(
  code: string,
  tokens: Tokens,
  from: number,
  to: number,
  matches: readonly number[] = [],
  matchLength = 0,
  current = -1,
): Segment[] {
  const points = new Set([from, to])
  const clip = (value: number) => Math.min(to, Math.max(from, value))

  const firstToken = firstEndingAfter(tokens.ends, tokens.count, from)
  for (let index = firstToken; index < tokens.count && tokens.starts[index]! < to; index++) {
    points.add(clip(tokens.starts[index]!))
    points.add(clip(tokens.ends[index]!))
  }

  const ends = matchLength ? matches.map((start) => start + matchLength) : []
  const firstMatch = matchLength ? firstEndingAfter(ends, ends.length, from) : matches.length
  for (let index = firstMatch; index < matches.length && matches[index]! < to; index++) {
    points.add(clip(matches[index]!))
    points.add(clip(ends[index]!))
  }

  const sorted = Array.from(points).sort((a, b) => a - b)
  const result: Segment[] = []
  let token = firstToken
  let match = firstMatch

  for (let index = 0; index < sorted.length - 1; index++) {
    const start = sorted[index]!
    const end = sorted[index + 1]!
    while (token < tokens.count && tokens.ends[token]! <= start) token++
    while (match < matches.length && ends[match]! <= start) match++

    const classes: string[] = []
    if (token < tokens.count && tokens.starts[token]! <= start)
      classes.push(KIND_CLASS[tokens.kinds[token]!]!)
    if (match < matches.length && matches[match]! <= start) {
      classes.push(match === current ? 'hl-match hl-current' : 'hl-match')
    }
    result.push({ text: code.slice(start, end), className: classes.join(' ') })
  }

  return result
}

export interface CodeViewerProps {
  code: string
  language: CodeLanguage
  /** Sorted start offsets of search hits. */
  matches?: readonly number[]
  matchLength?: number
  /** Index into `matches` to highlight and scroll to. */
  current?: number
  class?: string
}

const LINE_HEIGHT = 18
const OVERSCAN = 20
const MAX_LINE = 4000

/**
 * Read-only code view with line numbers, syntax highlighting and search hits. Only the visible
 * lines are in the DOM, and very long lines are cut, so large files stay smooth.
 */
export function CodeViewer(props: CodeViewerProps) {
  let scroller!: HTMLDivElement
  let probe!: HTMLSpanElement
  const [top, setTop] = createSignal(0)
  const [height, setHeight] = createSignal(400)
  const [charWidth, setCharWidth] = createSignal(7.2)

  const tokens = createMemo(() => tokenize(props.code, props.language))
  const starts = createMemo(() => lineStarts(props.code))

  const longest = createMemo(() => {
    const lines = starts()
    let max = 0
    for (let index = 0; index < lines.length; index++) {
      const end = index + 1 < lines.length ? lines[index + 1]! - 1 : props.code.length
      max = Math.max(max, end - lines[index]!)
    }
    return Math.min(max, MAX_LINE + 2)
  })

  const visible = createMemo(() => {
    const first = Math.max(0, Math.floor(top() / LINE_HEIGHT) - OVERSCAN)
    const last = Math.min(starts().length, Math.ceil((top() + height()) / LINE_HEIGHT) + OVERSCAN)
    return Array.from({ length: Math.max(0, last - first) }, (_, index) => first + index)
  })

  const gutter = () => `calc(${String(starts().length).length + 1}ch + 4px)`

  onMount(() => {
    const width = probe.getBoundingClientRect().width / 10
    if (width > 0) setCharWidth(width)
    const win = scroller.ownerDocument.defaultView ?? window
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTop(scroller.scrollTop))
    }
    const measure = () => setHeight(scroller.clientHeight || 400)
    measure()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    const observer =
      typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(measure) : undefined
    observer?.observe(scroller)
    onCleanup(() => {
      cancelAnimationFrame(frame)
      scroller.removeEventListener('scroll', onScroll)
      observer?.disconnect()
    })
  })

  createEffect(
    on([() => props.current, () => props.matches], () => {
      const offset = props.matches?.[props.current ?? -1]
      if (offset === undefined) return
      const line = lineAt(starts(), offset)
      const lineTop = line * LINE_HEIGHT
      if (
        lineTop < scroller.scrollTop ||
        lineTop > scroller.scrollTop + scroller.clientHeight - LINE_HEIGHT * 2
      ) {
        scroller.scrollTop = Math.max(0, lineTop - scroller.clientHeight / 2)
      }
      const column = offset - starts()[line]!
      const left = column * charWidth()
      const textWidth = scroller.clientWidth - 60
      if (left < scroller.scrollLeft || left > scroller.scrollLeft + textWidth) {
        scroller.scrollLeft = Math.max(0, left - textWidth / 2)
      }
      setTop(scroller.scrollTop)
    }),
  )

  const Line = (lineProps: { index: number }): JSX.Element => {
    const content = createMemo(() => {
      const lines = starts()
      const from = lines[lineProps.index]!
      const end =
        lineProps.index + 1 < lines.length ? lines[lineProps.index + 1]! - 1 : props.code.length
      const to = Math.min(end, from + MAX_LINE)
      return {
        parts: segments(
          props.code,
          tokens(),
          from,
          to,
          props.matches,
          props.matchLength ?? 0,
          props.current ?? -1,
        ),
        cut: end - to,
      }
    })

    return (
      <div class="hl-line" style={{ top: `${lineProps.index * LINE_HEIGHT}px` }}>
        <span class="hl-gutter" style={{ width: gutter() }}>
          {lineProps.index + 1}
        </span>
        <span class="hl-text">
          <For each={content().parts}>
            {(part) =>
              part.className ? <span class={part.className}>{part.text}</span> : part.text
            }
          </For>
          {content().cut > 0 ? (
            <span class="hl-cut">{` … ${content().cut} more characters`}</span>
          ) : null}
        </span>
      </div>
    )
  }

  return (
    <div ref={scroller} class={props.class ? `hl-scroll ${props.class}` : 'hl-scroll'}>
      <span ref={probe} class="hl-probe" aria-hidden="true">
        0000000000
      </span>
      <div
        class="hl-inner"
        style={{
          height: `${starts().length * LINE_HEIGHT}px`,
          width: `calc(${gutter()} + ${longest() + 4}ch)`,
        }}
      >
        <For each={visible()}>{(index) => <Line index={index} />}</For>
      </div>
    </div>
  )
}

/** Styles for {@link CodeViewer}. Inject them next to the panel styles. */
export const codeViewerStyles = `
.hl-scroll{position:relative;height:100%;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;font-family:var(--noah-font-mono);font-size:12px}
.hl-inner{position:relative;min-width:100%}
.hl-probe{position:absolute;visibility:hidden;white-space:pre}
.hl-line{position:absolute;left:0;right:0;display:flex;height:${LINE_HEIGHT}px;line-height:${LINE_HEIGHT}px;white-space:pre}
.hl-gutter{position:sticky;left:0;z-index:1;flex:none;padding-left:4px;padding-right:1ch;text-align:right;color:var(--noah-muted);background:var(--noah-bg);border-right:1px solid var(--noah-bg-alt);margin-right:1ch;user-select:none;-webkit-user-select:none}
.hl-comment{color:var(--noah-null);font-style:italic}
.hl-string{color:var(--noah-string)}
.hl-num{color:var(--noah-number)}
.hl-keyword,.hl-tag{color:var(--noah-keyword)}
.hl-attr,.hl-prop{color:var(--noah-name)}
.hl-match{background:rgb(255 213 0 / 0.35);border-radius:2px}
.hl-current{background:rgb(255 150 0 / 0.75);outline:1px solid rgb(255 150 0)}
.hl-cut{color:var(--noah-muted);font-style:italic}
`
