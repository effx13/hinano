import { describe, expect, it } from 'vitest'
import { isIncomplete, wrapAwait } from '../src/repl'

// oxlint-disable-next-line no-eval
const run = (code: string) => (0, eval)(wrapAwait(code)) as Promise<unknown>

describe('wrapAwait', () => {
  it.each([
    'fetch("/a")',
    'async function f() { await 1 }',
    'const f = async () => { await 1 }',
    '"await"',
  ])('leaves %s alone', (code) => expect(wrapAwait(code)).toBe(code))

  it('returns the value of an expression', async () => {
    expect(await run('await Promise.resolve(2);')).toBe(2)
    expect(await run('(await Promise.resolve({ a: 1 })).a')).toBe(1)
  })

  it('keeps declared variables', async () => {
    const scope = globalThis as Record<string, unknown>
    expect(await run('const wrapA = await Promise.resolve(3)')).toBe(3)
    await run('let wrapB = await Promise.resolve(4)\nconst wrapC = wrapB + 1')
    expect([scope.wrapA, scope.wrapB, scope.wrapC]).toEqual([3, 4, 5])
    for (const name of ['wrapA', 'wrapB', 'wrapC']) delete scope[name]
  })

  it('runs the code once even when it fails with a SyntaxError', async () => {
    const scope = globalThis as Record<string, unknown>
    scope.wrapRuns = 0
    await expect(run('await JSON.parse((wrapRuns++, "{"))')).rejects.toThrow(SyntaxError)
    expect(scope.wrapRuns).toBe(1)
    delete scope.wrapRuns
  })
})

describe('isIncomplete', () => {
  it.each(['function f() {', '[1, 2', 'f(`a', 'foo("a", {'])('waits for more after %s', (code) =>
    expect(isIncomplete(code)).toBe(true),
  )

  it.each(['f("{")', "'it\\'s ('", '`(`', 'a }', '({ a: [1] })', 'x = 1'])('runs %s', (code) =>
    expect(isIncomplete(code)).toBe(false),
  )
})
