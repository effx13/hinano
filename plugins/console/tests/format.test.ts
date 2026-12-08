import type { RemoteObject } from '@hinano/protocol'
import { describe, expect, it } from 'vitest'
import { parseCompletionQuery } from '../src/completion'
import { functionSignature } from '@hinano/ui/format'
import { formatArgs, sanitizeStyle } from '../src/format'

const str = (value: string): RemoteObject => ({ type: 'string', value })
const num = (value: number): RemoteObject => ({ type: 'number', value, description: String(value) })

describe('formatArgs', () => {
  it('applies format specifiers', () => {
    const parts = formatArgs([str('%s is %d%% done'), str('job'), num(42.7)])
    expect(parts).toEqual([{ kind: 'text', text: 'job is 42% done' }])
  })

  it('applies %c styles and appends remaining args', () => {
    const parts = formatArgs([str('%cred'), str('color: red; position: fixed'), num(1)])
    expect(parts).toEqual([
      { kind: 'text', text: 'red', style: 'color: red' },
      { kind: 'text', text: ' ' },
      { kind: 'value', value: num(1) },
    ])
  })

  it('joins non-string first args with spaces', () => {
    expect(formatArgs([num(1), str('a')])).toEqual([
      { kind: 'value', value: num(1) },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'a' },
    ])
  })
})

describe('sanitizeStyle', () => {
  it('drops layout and url rules', () => {
    expect(sanitizeStyle('color:red;position:absolute;background:url(x)')).toBe('color:red')
  })
})

describe('functionSignature', () => {
  it('summarises functions', () => {
    expect(functionSignature('function foo(a, b) { return a }')).toBe('foo(a, b)')
    expect(functionSignature('async (x) => x')).toBe('async (x) => {…}')
    expect(functionSignature('class Foo extends Bar {}')).toBe('class Foo')
  })
})

describe('parseCompletionQuery', () => {
  it('parses member access and globals', () => {
    expect(parseCompletionQuery('document.bo')).toEqual({ base: 'document', prefix: 'bo' })
    expect(parseCompletionQuery('x = window.')).toEqual({ base: 'window', prefix: '' })
    expect(parseCompletionQuery('cons')).toEqual({ base: '', prefix: 'cons' })
  })

  it('ignores literals and calls', () => {
    expect(parseCompletionQuery('1.')).toBeNull()
    expect(parseCompletionQuery('"abc".len')).toBeNull()
    expect(parseCompletionQuery('foo().ba')).toBeNull()
  })
})
