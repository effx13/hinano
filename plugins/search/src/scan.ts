/** One match, with the piece of its line shown in the results. */
export interface Match {
  /** Line number, from 1. */
  line: number
  /** Where the match starts in its line, from 0. */
  column: number
  /** Where the match starts in the file. */
  offset: number
  /** Length of the whole match. */
  length: number
  before: string
  /** The matched text, cut at 200 characters. */
  hit: string
  after: string
}

/** Progress and results of searching one file. */
export interface ScanState {
  /** Where to continue, in the file. */
  position: number
  /** Where the current line starts, in the file. */
  lineStart: number
  line: number
  matches: Match[]
  /** Number of matches, including those beyond the kept ones. */
  count: number
}

export interface ScanLimits {
  /** Matches kept per file. */
  kept: number
  /** Matches counted per file before the search of it stops. */
  counted: number
  /** Longest piece of a line handed to the pattern at once. */
  segment: number
}

export interface QueryOptions {
  matchCase: boolean
  regex: boolean
}

export const LIMITS: ScanLimits = { kept: 1000, counted: 10_000, segment: Infinity }

export const newScan = (): ScanState => ({
  position: 0,
  lineStart: 0,
  line: 1,
  matches: [],
  count: 0,
})

/**
 * Builds the pattern for a query.
 *
 * @throws SyntaxError when `options.regex` is set and the query is not a valid regular expression.
 */
export function createPattern(query: string, options: QueryOptions): RegExp {
  const source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
  return new RegExp(source, options.matchCase ? 'g' : 'gi')
}

/** A query split into the text to find and the files to look in. */
export interface ParsedQuery {
  text: string
  /** Whether a file is to be searched, by its URL and name. */
  accepts(...names: string[]): boolean
}

/**
 * Takes `file:name` and `-file:name` out of a query, as Search in Chrome DevTools does. They
 * limit the search to files whose URL or name contains `name`, or leave those out.
 */
export function parseQuery(query: string): ParsedQuery {
  const wanted: string[] = []
  const unwanted: string[] = []
  const text = query.replace(
    /(^|\s)(-?)file:(?:"([^"]*)"|(\S+))/g,
    (_, before: string, minus: string, quoted?: string, plain?: string) => {
      const name = (quoted ?? plain ?? '').toLowerCase()
      if (name) (minus ? unwanted : wanted).push(name)
      return before
    },
  )
  if (!wanted.length && !unwanted.length) return { text: query, accepts: () => true }
  return {
    text: text.trim(),
    accepts(...names) {
      const all = names.join('\n').toLowerCase()
      const has = (name: string) => all.includes(name)
      return wanted.every(has) && !unwanted.some(has)
    },
  }
}

/** Whether a pattern repeats a group that itself repeats, the usual cause of endless matching. */
export function isRisky(source: string): boolean {
  const groups = [false]
  let inClass = false
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!
    if (char === '\\') index++
    else if (inClass) inClass = char !== ']'
    else if (char === '[') inClass = true
    else if (char === '(') groups.push(false)
    else if (char === ')') {
      const repeats = groups.pop()
      if (repeats && /[+*{]/.test(source[index + 1] ?? '')) return true
      groups[groups.length - 1] ||= !!repeats
    } else if ('*+{|'.includes(char)) groups[groups.length - 1] = true
  }
  return false
}

/**
 * Searches `text` line by line from where `state` left off, until `deadline` in epoch
 * milliseconds. It also runs inside a worker from its source text, so it refers to nothing
 * outside itself.
 *
 * @returns Whether the search of the file is complete.
 */
export function scan(
  text: string,
  pattern: RegExp,
  state: ScanState,
  limits: ScanLimits,
  deadline: number,
): boolean {
  let steps = 0
  while (state.position <= text.length) {
    let lineEnd = text.indexOf('\n', state.position)
    if (lineEnd < 0) lineEnd = text.length
    const visibleEnd =
      text[lineEnd - 1] === '\r' && lineEnd > state.lineStart ? lineEnd - 1 : lineEnd
    const from =
      limits.segment === Infinity
        ? state.lineStart
        : state.lineStart +
          Math.floor((state.position - state.lineStart) / limits.segment) * limits.segment
    const end = Math.min(visibleEnd, from + limits.segment)
    const piece = text.slice(from, end)

    pattern.lastIndex = state.position - from
    let match: RegExpExecArray | null
    while ((match = pattern.exec(piece))) {
      const hit = match[0]
      if (!hit) {
        pattern.lastIndex++
        continue
      }
      const offset = from + match.index
      state.count++
      if (state.matches.length < limits.kept) {
        const start = Math.max(state.lineStart, offset - 24)
        const stop = offset + hit.length
        const before = text.slice(start, offset)
        state.matches.push({
          line: state.line,
          column: offset - state.lineStart,
          offset,
          length: hit.length,
          before:
            start > state.lineStart ? `…${before.replace(/^\s+/, '')}` : before.replace(/^\s+/, ''),
          hit: hit.slice(0, 200),
          after: text.slice(stop, Math.min(visibleEnd, stop + 120)),
        })
      }
      if (state.count >= limits.counted) return true
      if (++steps % 64 === 0 && Date.now() > deadline) {
        state.position = from + pattern.lastIndex
        return false
      }
    }

    if (end < visibleEnd) state.position = end
    else {
      state.position = state.lineStart = lineEnd + 1
      state.line++
    }
    if ((end - from > 5000 || ++steps % 256 === 0) && Date.now() > deadline) {
      return state.position > text.length
    }
  }
  return true
}
