import type { Match } from './scan'

/** One line of the viewer. */
export interface ContextLine {
  number: number
  /** Text before the match, or the whole line when the match is not on it. */
  before: string
  hit: string
  after: string
}

const LINES = 100
const LONG = 400
const AROUND = 1500

const cut = (text: string) => (text.length > LONG ? `${text.slice(0, LONG)}…` : text)

/** The lines around a match, with long ones cut. */
export function contextLines(text: string, match: Match): ContextLine[] {
  const lineStart = match.offset - match.column
  const stop = match.offset + Math.min(match.length, AROUND)

  const above: ContextLine[] = []
  for (let end = lineStart - 1; end >= 0 && above.length < LINES;) {
    const start = text.lastIndexOf('\n', end - 1) + 1
    above.push({
      number: match.line - above.length - 1,
      before: cut(text.slice(start, end)),
      hit: '',
      after: '',
    })
    if (!end) break
    end = start - 1
  }

  let lineEnd = text.indexOf('\n', stop)
  if (lineEnd < 0) lineEnd = text.length
  const from = Math.max(lineStart, match.offset - AROUND)
  const to = Math.min(lineEnd, stop + AROUND)
  const lines = above.reverse()
  lines.push({
    number: match.line,
    before: (from > lineStart ? '…' : '') + text.slice(from, match.offset),
    hit: text.slice(match.offset, stop),
    after: text.slice(stop, to) + (to < lineEnd ? '…' : ''),
  })

  for (let index = 1; index <= LINES && lineEnd < text.length; index++) {
    const start = lineEnd + 1
    lineEnd = text.indexOf('\n', start)
    if (lineEnd < 0) lineEnd = text.length
    lines.push({
      number: match.line + index,
      before: cut(text.slice(start, lineEnd)),
      hit: '',
      after: '',
    })
  }
  return lines
}
