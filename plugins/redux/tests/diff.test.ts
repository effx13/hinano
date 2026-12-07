import { describe, expect, it } from 'vitest'
import { diff, preview } from '../src/diff'

describe('diff', () => {
  it('walks into changed branches only', () => {
    const shared = { untouched: true }
    const before = { shared, todos: [{ text: 'a', done: false }], 'odd key': 1 }
    const after = { shared, todos: [{ text: 'a', done: true }, { text: 'b' }], 'odd key': 2 }
    expect(diff(before, after)).toEqual([
      { path: 'todos[0].done', kind: 'changed', before: false, after: true },
      { path: 'todos[1]', kind: 'added', after: { text: 'b' } },
      { path: '["odd key"]', kind: 'changed', before: 1, after: 2 },
    ])
  })

  it('reports removed keys and replaced values', () => {
    expect(diff({ a: 1, b: new Date(0) }, { b: new Date(1) })).toEqual([
      { path: 'a', kind: 'removed', before: 1 },
      { path: 'b', kind: 'changed', before: new Date(0), after: new Date(1) },
    ])
    expect(diff(1, 2)).toEqual([{ path: '(root)', kind: 'changed', before: 1, after: 2 }])
    expect(diff({ a: 1 }, { a: 1 })).toEqual([])
  })

  it('previews values on one line', () => {
    expect(preview(undefined)).toBe('undefined')
    expect(preview({ a: 'x'.repeat(100) }, 10)).toBe('{"a":"xxx…')
    expect(preview(() => 1)).toBe('ƒ()')
    expect(preview(BigInt(1))).toBe('1n')
  })
})
