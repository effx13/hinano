import type { CodeLanguage } from '@hinano/ui/code-highlight'

const COMMENT = /\/\*[^]*?(?:\*\/|$)|\/\/.*/y
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n]){0,500}]|[^/\\[\n]){1,2000}\/\w*/y
const BEFORE_REGEX =
  /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|in|of|else|do|void|throw|yield|await))\s*$/
const JOINED = /^[ \t]*(?:[,;.)\]]|else\b|catch\b|finally\b)/

function skipString(code: string, start: number): number {
  const quote = code[start]
  let index = start + 1
  for (; index < code.length && code[index] !== quote; index++) {
    if (code[index] === '\\') index++
    else if (quote !== '`') {
      if (code[index] === '\n') return index
    } else if (code[index] === '$' && code[index + 1] === '{') {
      for (let depth = 0; index < code.length; index++) {
        const char = code[index]!
        const end = char === '/' && (skip(COMMENT, code, index) || skipRegex(code, index))
        if (end) index = end - 1
        else if ('"\'`'.includes(char)) index = skipString(code, index) - 1
        else if (char === '{') depth++
        else if (char === '}' && !--depth) break
      }
    }
  }
  return index + 1
}

function skip(pattern: RegExp, code: string, index: number): number {
  pattern.lastIndex = index
  return pattern.test(code) ? pattern.lastIndex : 0
}

function skipRegex(code: string, index: number): number {
  const before = code.slice(Math.max(0, index - 12), index)
  return BEFORE_REGEX.test(before) ? skip(REGEX, code, index) : 0
}

/**
 * Re-indents minified JavaScript or CSS: a line break after `{`, `}` and `;`, and after `,` in
 * JavaScript outside parentheses and brackets, with two-space indentation. Strings, comments and
 * regular expressions are copied as they are.
 */
export function prettyCode(code: string, language: 'js' | 'css'): string {
  const js = language === 'js'
  const out: string[] = []
  const blocks: number[] = []
  let line = ''
  let parens = 0
  let index = 0

  const newline = (extra = parens ? 1 : 0) => {
    const trimmed = line.trimEnd()
    if (trimmed) out.push(trimmed)
    line = '  '.repeat(blocks.length + extra)
  }

  while (index < code.length) {
    const char = code[index]!
    let end = 0
    if (char === '"' || char === "'" || (js && char === '`')) end = skipString(code, index)
    else if (char === '/') {
      end = (js || !parens ? skip(COMMENT, code, index) : 0) || (js ? skipRegex(code, index) : 0)
    }
    if (end) {
      line += code.slice(index, end)
      index = end
      continue
    }

    index++
    if (/\s/.test(char)) {
      const from = index - 1
      while (/\s/.test(code[index] ?? '')) index++
      if (code.slice(from, index).includes('\n'))
        newline(/[)\]]/.test(code[index]!) ? 0 : undefined)
      else if (/\S/.test(line)) line += ' '
    } else if (char === '{') {
      line = /\S/.test(line) ? `${line.trimEnd()} {` : `${line}{`
      blocks.push(parens)
      parens = 0
      newline()
    } else if (char === '}') {
      parens = 0
      const outer = blocks.pop() ?? 0
      newline()
      parens = outer
      line += char
      const joined = js && JOINED.exec(code.slice(index, index + 20))
      if (!joined) newline()
      else if (/\w/.test(code[index]!)) line += ' '
    } else {
      line += char
      if (char === '(' || char === '[') parens++
      else if (char === ')' || char === ']') parens = Math.max(0, parens - 1)
      else if (!parens && (char === ';' || (js && char === ','))) newline()
    }
  }

  newline()
  return out.join('\n')
}

/**
 * Formats minified code for reading. This is the `{}` button in the Sources viewer.
 *
 * JSON is parsed and printed with two-space indentation. JavaScript and CSS get a line break
 * after `{`, `}` and `;`, JavaScript also after `,` outside parentheses and brackets, with
 * two-space indentation; strings, comments, template literals and regular expressions are copied
 * as they are. It is a fast re-indenter, not a full formatter, so the output is meant for
 * reading, not for running.
 *
 * @param code - The source text.
 * @param language - `json`, `js` or `css`. Other languages are returned unchanged.
 * @returns The formatted code, or `code` itself when it is invalid JSON or the language is
 * not supported.
 *
 * @example
 * prettyPrint('{"a":1,"b":[2,3]}', 'json')
 * prettyPrint('a{color:red;margin:0}', 'css')
 */
export function prettyPrint(code: string, language: CodeLanguage): string {
  if (language === 'json') {
    try {
      return JSON.stringify(JSON.parse(code), null, 2)
    } catch {
      return code
    }
  }
  if (language === 'js' || language === 'css') return prettyCode(code, language)
  return code
}
