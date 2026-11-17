import { describe, expect, it } from 'vitest'
import { codeLanguage, lineAt, lineStarts, segments, tokenize } from '../src/code-highlight'

const classesOf = (code: string, language: Parameters<typeof tokenize>[1]) =>
  segments(code, tokenize(code, language), 0, code.length)
    .filter((part) => part.className)
    .map((part) => `${part.className}:${part.text}`)

describe('code highlight', () => {
  it('tokenizes JavaScript', () => {
    expect(classesOf('const a = "x" // note\nreturn 42', 'js')).toEqual([
      'hl-keyword:const',
      'hl-string:"x"',
      'hl-comment:// note',
      'hl-keyword:return',
      'hl-num:42',
    ])
  })

  it('tokenizes JSON keys apart from values', () => {
    expect(classesOf('{"a": "b", "n": 1, "t": true}', 'json')).toEqual([
      'hl-prop:"a"',
      'hl-string:"b"',
      'hl-prop:"n"',
      'hl-num:1',
      'hl-prop:"t"',
      'hl-keyword:true',
    ])
  })

  it('tokenizes CSS and HTML', () => {
    expect(classesOf('a:hover { color: #fff; margin: 2px }', 'css')).toEqual([
      'hl-prop:color',
      'hl-num:#fff',
      'hl-prop:margin',
      'hl-num:2px',
    ])
    expect(classesOf('<a href="x">t</a>', 'html')).toEqual([
      'hl-tag:<a',
      'hl-attr: href',
      'hl-string:"x"',
      'hl-tag:>',
      'hl-tag:</a',
      'hl-tag:>',
    ])
  })

  it('keeps multi-line comments highlighted on every line', () => {
    const code = 'a /* one\ntwo */ b'
    const tokens = tokenize(code, 'js')
    const starts = lineStarts(code)
    expect(segments(code, tokens, starts[1]!, code.length)).toEqual([
      { text: 'two */', className: 'hl-comment' },
      { text: ' b', className: '' },
    ])
  })

  it('marks search hits and the current one', () => {
    const code = 'let foo = foo'
    const parts = segments(code, tokenize(code, 'js'), 0, code.length, [4, 10], 3, 1)
    expect(parts.filter((part) => part.className.includes('hl-match'))).toEqual([
      { text: 'foo', className: 'hl-match' },
      { text: 'foo', className: 'hl-match hl-current' },
    ])
  })

  it('finds lines and languages', () => {
    const starts = lineStarts('a\nbb\n\nc')
    expect(Array.from(starts)).toEqual([0, 2, 5, 6])
    expect(lineAt(starts, 3)).toBe(1)
    expect(lineAt(starts, 6)).toBe(3)
    expect(codeLanguage('https://x.test/app.min.js?v=1')).toBe('js')
    expect(codeLanguage('/data', 'application/json')).toBe('json')
    expect(codeLanguage('/readme.txt')).toBe('text')
  })

  it('handles large files', () => {
    const code = 'function f(a) { return a + 1 } // x\n'.repeat(20_000)
    const tokens = tokenize(code, 'js')
    expect(tokens.count).toBe(20_000 * 4)
  })
})
