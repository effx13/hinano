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

  it('converts numbers like the console does', () => {
    const parts = formatArgs([
      str('%d %i %f %d %s %s'),
      str('12px'),
      num(1.9),
      str('1.5'),
      { type: 'object', description: 'Object', objectId: '1' },
      { type: 'undefined' },
      { type: 'object', subtype: 'null', value: null },
    ])
    expect(parts).toEqual([{ kind: 'text', text: '12 1 1.5 NaN undefined null' }])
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

  it('keeps colors, gradients, var and calc', () => {
    const css = [
      'color: rgb(255 0 0 / 50%)',
      'background: linear-gradient(to right, hsl(0 100% 50%), oklch(70% 0.1 200))',
      'background-color: RGBA(0, 0, 0, 0.5)',
      'padding: calc((1px + 2px) * 2) var(--gap, 4px)',
      'font: bold 12px "Fira Code", monospace',
      'border: 1px solid color(display-p3 1 0 0)',
      'background: linear-gradient(rgb(255,0,0), blue)',
      'margin: calc(var(--a) + 1px)',
    ].join(';')
    expect(sanitizeStyle(css)).toBe(css)
  })

  it.each([
    'background: image-set("https://evil.example/x.png" 1x)',
    'background: -webkit-image-set(url(https://evil.example/x.png) 1x)',
    'background: \\75rl(https://evil.example/x.png)',
    'background: u\\rl(https://evil.example/x.png)',
    'color: r\\67 b(1 2 3)',
    'font-family: "a\\22 "',
    'background: URL(https://evil.example/x.png)',
    'background: url (https://evil.example/x.png)',
    'background: url/**/(https://evil.example/x.png)',
    'background: linear-gradient(red, blue), url(https://evil.example/x.png)',
    'background: linear-gradient(url(https://evil.example/x.png), red)',
    'background: cross-fade(url(a), url(b))',
    'background: element(#secret)',
    'background: paint(worklet)',
    'color: expression(alert(1))',
    'color: attr(data-x)',
    'font-family: x; @import "https://evil.example/x.css"',
    'color: red; @import url(https://evil.example/x.css)',
    'border-image: src("https://evil.example/x.png")',
    'text-decoration: env(safe-area-inset-top)',
    ': red',
    'color',
  ])('rejects %s', (css) => {
    expect(sanitizeStyle(css)).not.toMatch(
      /evil|url|import|expression|attr|element|paint|env|src|\\/i,
    )
  })

  it('keeps the safe declarations next to a rejected one', () => {
    expect(sanitizeStyle('color: red; background: image-set("x" 1x); font-weight: bold')).toBe(
      'color: red;font-weight: bold',
    )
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

  it('parses optional chaining and array items', () => {
    expect(parseCompletionQuery('a?.b.c')).toEqual({ base: 'a.b', prefix: 'c' })
    expect(parseCompletionQuery('list[0].na')).toEqual({ base: 'list[0]', prefix: 'na' })
  })

  it('ignores literals and calls', () => {
    expect(parseCompletionQuery('1.')).toBeNull()
    expect(parseCompletionQuery('"abc".len')).toBeNull()
    expect(parseCompletionQuery('foo().ba')).toBeNull()
  })
})
