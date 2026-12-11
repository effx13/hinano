import type { CallFrame, StackTrace } from '@hinano/protocol'

const POSITION = /:(\d+):(\d+)\)?$/

// Pages control stack strings, so one regex with several lazy groups could backtrack for seconds.
function parseFrame(line: string): CallFrame | undefined {
  const position = POSITION.exec(line)
  if (!position) return undefined
  const head = line.slice(0, position.index).trim()
  const isV8 = head.startsWith('at ')
  const location = isV8 ? head.slice(3) : head
  const separator = isV8 ? ' (' : '@'
  const split = location.indexOf(separator)
  if (!isV8 && (split < 0 || line.endsWith(')'))) return undefined
  const url = split < 0 ? location : location.slice(split + separator.length)
  if (!url) return undefined
  return {
    functionName: split < 0 ? '' : location.slice(0, split),
    url,
    lineNumber: Number(position[1]) - 1,
    columnNumber: Number(position[2]) - 1,
  }
}

/**
 * Parses an `Error.prototype.stack` string into protocol call frames.
 *
 * @param stack - A stack string in V8 (`at fn (url:1:2)`) or Firefox/Safari (`fn@url:1:2`)
 * format. Lines that match neither, such as the leading `Error: message`, are skipped.
 * @param skip - Number of innermost frames to drop.
 * @returns The frames with 0-based line and column numbers, or `undefined` when `stack` is
 * empty. A stack with no recognizable frames gives an empty `callFrames` list.
 *
 * @example
 * ```ts
 * const trace = parseStack(error.stack)
 * trace?.callFrames[0] // { functionName: 'load', url: 'https://app/main.js', lineNumber: 9, columnNumber: 4 }
 * ```
 */
export function parseStack(stack: string | undefined, skip = 0): StackTrace | undefined {
  if (!stack || !stack.split) return undefined
  const callFrames: CallFrame[] = []
  for (const line of stack.split('\n')) {
    const frame = parseFrame(line)
    if (frame) callFrames.push(frame)
  }
  return { callFrames: callFrames.slice(skip) }
}

/**
 * Captures the current call stack.
 *
 * @param skip - Number of frames to drop above the caller. `0` makes the caller of
 * `captureStack` the first frame; use more to hide your own wrappers, as the console hook
 * does to point at the page's `console.trace` call.
 * @returns The parsed stack, or `undefined` when the engine provides none.
 */
export function captureStack(skip: number): StackTrace | undefined {
  return parseStack(new Error().stack, skip + 1)
}
