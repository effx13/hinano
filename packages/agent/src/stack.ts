import type { CallFrame, StackTrace } from '@hinano/protocol'

const V8_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/
const GECKO_FRAME = /^(.*?)@(.+?):(\d+):(\d+)$/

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
  if (!stack) return undefined
  const callFrames: CallFrame[] = []
  for (const line of stack.split('\n')) {
    const match = V8_FRAME.exec(line) || GECKO_FRAME.exec(line)
    if (!match) continue
    callFrames.push({
      functionName: match[1] || '',
      url: match[2] || '',
      lineNumber: Number(match[3]) - 1,
      columnNumber: Number(match[4]) - 1,
    })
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
