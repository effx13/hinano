import type { JSX } from 'solid-js'
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount } from 'solid-js'

/**
 * Languages the built-in highlighter understands. `'js'` also covers
 * TypeScript and JSX well enough for reading; `'text'` turns highlighting off.
 *
 * @see {@link codeLanguage} to pick one from a URL or MIME type.
 */
export type CodeLanguage = 'js' | 'css' | 'html' | 'json' | 'text'

/**
 * Highlight tokens of a piece of code, stored as parallel typed arrays instead
 * of objects so that files with hundreds of thousands of tokens stay cheap.
 * Token `i` covers `code.slice(starts[i], ends[i])` and has kind `kinds[i]`.
 * Tokens are sorted by offset and never overlap.
 *
 * @remarks
 * The arrays are over-allocated: only the first `count` entries are valid.
 *
 * @see {@link tokenize}
 */
export interface Tokens {
  /** Start offset of each token in the code, in UTF-16 code units. */
  starts: Uint32Array
  /** End offset (exclusive) of each token. */
  ends: Uint32Array
  /**
   * Kind of each token (comment, string, number, keyword, tag, attribute or
   * property), mapped to an `hl-*` class by {@link segments}.
   */
  kinds: Uint8Array
  /** Number of valid tokens at the start of the arrays. */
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

function grow<T extends Uint32Array | Uint8Array>(array: T, next: T): T {
  next.set(array)
  return next
}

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

/**
 * Picks a highlight language from a URL or file name and, optionally, a MIME
 * type. The query string and hash are ignored, and a MIME type wins over the
 * file extension.
 *
 * Maps JSON and source maps (`.json`, `.map`) to `'json'`, `.css` to `'css'`,
 * `.html`/`.htm` to `'html'`, and `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.tsx`
 * to `'js'`. Anything else is `'text'`.
 *
 * @param url - Resource URL or file name, such as
 * `https://example.com/app.js?v=3`.
 * @param mimeType - MIME type from the response, if known. Defaults to an
 * empty string.
 * @returns The language to pass to {@link CodeViewer} or {@link tokenize}.
 *
 * @example
 * codeLanguage('https://example.com/main.css?v=2') // 'css'
 * codeLanguage('/api/user', 'application/json; charset=utf-8') // 'json'
 */
export function codeLanguage(url: string, mimeType = ''): CodeLanguage {
  const path = url.split(/[?#]/)[0]!.toLowerCase()
  if (/json/.test(mimeType) || /\.(json|map)$/.test(path)) return 'json'
  if (mimeType.includes('css') || path.endsWith('.css')) return 'css'
  if (/html/.test(mimeType) || /\.html?$/.test(path)) return 'html'
  if (/javascript|ecmascript|module/.test(mimeType) || /\.(m?js|cjs|jsx|ts|tsx)$/.test(path))
    return 'js'
  return 'text'
}

/**
 * Splits code into highlight tokens with a small, regex-based grammar. It is
 * fast and forgiving rather than exact: unterminated strings and comments are
 * tolerated, and nothing is ever thrown for malformed input.
 *
 * {@link CodeViewer} calls this for you; use it directly only to build your own
 * highlighted view together with {@link segments}.
 *
 * @param code - Source text.
 * @param language - Grammar to use. `'text'` produces no tokens.
 * @returns Tokens in source order. See {@link Tokens}.
 */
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

/**
 * Computes the offset at which each line of `code` starts. Lines are split on
 * `\n` only, so a `\r` from CRLF line endings stays at the end of its line.
 *
 * @param code - Source text.
 * @returns One entry per line; the first is always `0`, and an empty string
 * has one line.
 *
 * @see {@link lineAt} for the reverse lookup.
 */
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

/**
 * Finds the line that contains a character offset, with a binary search.
 *
 * @param starts - Line start offsets from {@link lineStarts}.
 * @param offset - Character offset in the same code.
 * @returns Zero-based line index. Offsets past the end map to the last line.
 *
 * @example
 * const starts = lineStarts('a\nbc\nd')
 * lineAt(starts, 3) // 1
 */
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

/** A run of text that shares the same highlight classes, from {@link segments}. */
export interface Segment {
  /** The text of the run. */
  text: string
  /**
   * Space-separated classes for the run: an `hl-*` token class such as
   * `hl-string`, plus `hl-match` (and `hl-current` for the current hit) inside
   * search hits. Empty for plain text.
   */
  className: string
}

/**
 * Cuts the code between `from` and `to` into runs that share the same token
 * kind and search-hit state, ready to render as `<span>`s. This is the
 * building block {@link CodeViewer} uses for each visible line.
 *
 * @param code - Source text.
 * @param tokens - Tokens of the same code, from {@link tokenize}.
 * @param from - Start offset of the range, usually a line start.
 * @param to - End offset (exclusive) of the range.
 * @param matches - Start offsets of search hits, sorted ascending. Defaults to
 * none.
 * @param matchLength - Length of every search hit. With `0`, hits are not
 * marked. Defaults to `0`.
 * @param current - Index into `matches` of the hit to mark with `hl-current`.
 * Defaults to `-1`, meaning none.
 * @returns Contiguous segments that together cover exactly `from` to `to`, or
 * an empty array when the range is empty. The classes need
 * {@link codeViewerStyles}.
 *
 * @example
 * const code = 'const a = "x"'
 * segments(code, tokenize(code, 'js'), 0, code.length, [6], 1, 0)
 * // [{ text: 'const', className: 'hl-keyword' }, { text: ' ', className: '' },
 * //  { text: 'a', className: 'hl-match hl-current' }, ...]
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

/** Props of {@link CodeViewer}. */
export interface CodeViewerProps {
  /**
   * Full text to show. Changing it re-tokenizes the whole text, so avoid
   * updating it on every keystroke of an unrelated input.
   */
  code: string
  /** Highlight grammar. Use {@link codeLanguage} to pick one from a URL. */
  language: CodeLanguage
  /**
   * Start offsets of search hits in `code`, sorted ascending. Every hit is
   * `matchLength` characters long.
   */
  matches?: readonly number[]
  /**
   * Length of every search hit, usually the query length. Hits are not marked
   * while it is `0`.
   *
   * @default 0
   */
  matchLength?: number
  /**
   * Index into `matches` of the current hit. It is marked more strongly, and
   * whenever `current` or `matches` changes the viewer scrolls to bring it into
   * view, centering it if it was off screen.
   */
  current?: number
  /** Extra class names for the scroll container, added after `hl-scroll`. */
  class?: string
}

const LINE_HEIGHT = 18
const OVERSCAN = 20
const MAX_LINE = 4000

/**
 * Read-only code view with line numbers, syntax highlighting and search hits,
 * built for scripts and stylesheets of any size.
 *
 * Only the lines in view (plus a margin above and below) are in the DOM, so
 * multi-megabyte bundles scroll smoothly on phones. Lines longer than 4000
 * characters, typical of minified files, are cut and end with
 * `… N more characters`; search hits beyond the cut are not shown, so
 * pretty-print minified code first.
 *
 * @param props - See {@link CodeViewerProps}.
 * @returns A scroll container that fills its parent's height.
 *
 * @remarks
 * The viewer's styles are not part of `uiStyles`: inject
 * {@link codeViewerStyles} into your panel's root, as shown below, or the
 * lines will overlap. Give the parent a definite height, because the viewer
 * scrolls itself (`height: 100%`). Lines have a fixed height of 18px and
 * never wrap.
 *
 * @example
 * import { injectStyle } from '@hinano/plugin-kit'
 * import { CodeViewer, codeLanguage, codeViewerStyles } from '@hinano/ui/code-highlight'
 *
 * render(container, context) {
 *   const removeStyle = injectStyle(context.ui.root, codeViewerStyles + css, context.ui.nonce)
 *   const dispose = render(
 *     () => <CodeViewer code={source} language={codeLanguage(url, mimeType)} />,
 *     container,
 *   )
 *   return () => {
 *     dispose()
 *     removeStyle()
 *   }
 * }
 *
 * @example
 * <CodeViewer
 *   code={text()}
 *   language="js"
 *   matches={matches()}
 *   matchLength={query().length}
 *   current={current()}
 * />
 *
 * @see `CodeView` from `@hinano/ui/layout` for a lighter, unhighlighted view of
 * short text.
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
    const { width: shown } = scroller.getBoundingClientRect()
    const width = ((probe.getBoundingClientRect().width / 10) * scroller.offsetWidth) / shown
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
    <div ref={scroller} tabindex="0" class={props.class ? `hl-scroll ${props.class}` : 'hl-scroll'}>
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

/**
 * CSS for {@link CodeViewer} and the `hl-*` classes returned by
 * {@link segments}. Colors come from the `--hinano-*` theme tokens, so it follows
 * the light and dark themes.
 *
 * @remarks
 * Not included in `uiStyles`. Inject it into `context.ui.root` together with
 * your panel's own styles, and remove it in the `render` cleanup.
 *
 * @example
 * const removeStyle = injectStyle(context.ui.root, codeViewerStyles + css, context.ui.nonce)
 */
export const codeViewerStyles = `
.hl-scroll{position:relative;height:100%;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;font-family:var(--hinano-font-mono);font-size:12px}
.hl-inner{position:relative;min-width:100%}
.hl-probe{position:absolute;visibility:hidden;white-space:pre}
.hl-line{position:absolute;left:0;right:0;display:flex;height:${LINE_HEIGHT}px;line-height:${LINE_HEIGHT}px;white-space:pre}
.hl-gutter{position:sticky;left:0;z-index:1;flex:none;padding-left:4px;padding-right:1ch;text-align:right;color:var(--hinano-muted);background:var(--hinano-bg);border-right:1px solid var(--hinano-bg-alt);margin-right:1ch;user-select:none;-webkit-user-select:none}
.hl-comment{color:var(--hinano-null);font-style:italic}
.hl-string{color:var(--hinano-string)}
.hl-num{color:var(--hinano-number)}
.hl-keyword,.hl-tag{color:var(--hinano-keyword)}
.hl-attr,.hl-prop{color:var(--hinano-name)}
.hl-match{background:rgb(255 213 0 / 0.35);border-radius:2px}
.hl-current{background:rgb(255 150 0 / 0.75);outline:1px solid rgb(255 150 0)}
.hl-cut{color:var(--hinano-muted);font-style:italic}
`
