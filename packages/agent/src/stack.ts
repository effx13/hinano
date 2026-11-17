import type { CallFrame, StackTrace } from '@noah/protocol'

const V8_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/
const GECKO_FRAME = /^(.*?)@(.+?):(\d+):(\d+)$/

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

export function captureStack(skip: number): StackTrace | undefined {
  return parseStack(new Error().stack, skip + 1)
}
