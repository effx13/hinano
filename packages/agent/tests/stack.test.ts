import { describe, expect, it } from 'vitest'
import { parseStack } from '../src/stack.js'

const frames = (stack: string) =>
  parseStack(stack)!.callFrames.map((frame) => [
    frame.functionName,
    frame.url,
    frame.lineNumber,
    frame.columnNumber,
  ])

describe('parseStack', () => {
  it('reads V8 frames', () => {
    expect(
      frames(
        [
          'Error: boom',
          '    at load (https://app/main.js:10:5)',
          '    at https://app/main.js:2:1',
          '    at async Promise.all (index 0)',
          '    at eval (eval at run (https://app/a.js:1:2), <anonymous>:3:4)',
        ].join('\n'),
      ),
    ).toEqual([
      ['load', 'https://app/main.js', 9, 4],
      ['', 'https://app/main.js', 1, 0],
      ['eval', 'eval at run (https://app/a.js:1:2), <anonymous>', 2, 3],
    ])
  })

  it('reads Firefox and Safari frames', () => {
    expect(
      frames('load@https://app/main.js:10:5\n@https://app/main.js:2:1\n[native code]'),
    ).toEqual([
      ['load', 'https://app/main.js', 9, 4],
      ['', 'https://app/main.js', 1, 0],
    ])
  })

  it('stays fast on hostile lines', () => {
    const start = performance.now()
    for (const part of ['a (a', '@a', ':1', ' '])
      parseStack(`at ${part.repeat(50_000)}\n@${part.repeat(50_000)}x`)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
