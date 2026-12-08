import type { CodeLanguage } from '@hinano/ui/code-highlight'

const REGEX_BEFORE = new Set([
  '',
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  '}',
  ';',
  '+',
  '-',
  '*',
  '%',
  '<',
  '>',
  '~',
  '^',
])

function skipString(code: string, start: number): number {
  const quote = code[start]
  let index = start + 1
  while (index < code.length && code[index] !== quote) {
    if (code[index] === '\\') index++
    else if (quote !== '`' && code[index] === '\n') return index
    index++
  }
  return index + 1
}

function skipRegex(code: string, start: number): number {
  let index = start + 1
  let inClass = false
  while (index < code.length) {
    const char = code[index]
    if (char === '\\') index++
    else if (char === '[') inClass = true
    else if (char === ']') inClass = false
    else if (char === '/' && !inClass) break
    else if (char === '\n') return index
    index++
  }
  index++
  while (index < code.length && /[a-z]/i.test(code[index]!)) index++
  return index
}

/**
 * Re-indents minified JavaScript or CSS: a line break after `{`, `}` and `;`, with two-space
 * indentation. Strings, comments and regular expressions are copied as they are.
 */
export function prettyCode(code: string, language: 'js' | 'css'): string {
  const out: string[] = []
  let line = ''
  let indent = 0
  let parens = 0
  let last = ''
  let index = 0

  const newline = () => {
    const trimmed = line.trimEnd()
    if (trimmed.trim()) out.push(trimmed)
    line = '  '.repeat(Math.max(0, indent))
  }

  while (index < code.length) {
    const char = code[index]!
    const next = code[index + 1]

    if (char === '"' || char === "'" || (char === '`' && language === 'js')) {
      const end = skipString(code, index)
      line += code.slice(index, end)
      index = end
      last = char
      continue
    }
    if (char === '/' && next === '*') {
      const close = code.indexOf('*/', index + 2)
      const end = close < 0 ? code.length : close + 2
      line += code.slice(index, end)
      index = end
      continue
    }
    if (language === 'js' && char === '/' && next === '/') {
      const close = code.indexOf('\n', index)
      const end = close < 0 ? code.length : close
      line += code.slice(index, end)
      index = end
      continue
    }
    if (language === 'js' && char === '/' && REGEX_BEFORE.has(last)) {
      const end = skipRegex(code, index)
      line += code.slice(index, end)
      index = end
      last = '/'
      continue
    }

    if (/\s/.test(char)) {
      let end = index
      while (end < code.length && /\s/.test(code[end]!)) end++
      if (code.slice(index, end).includes('\n') && parens === 0) newline()
      else if (line.trim() && !line.endsWith(' ')) line += ' '
      index = end
      continue
    }

    if (char === '(' || char === '[') parens++
    if ((char === ')' || char === ']') && parens > 0) parens--

    if (char === '{') {
      line += line.trim() && !line.endsWith(' ') ? ' {' : '{'
      indent++
      newline()
    } else if (char === '}') {
      indent--
      newline()
      line += '}'
      let peek = index + 1
      while (peek < code.length && /[ \t]/.test(code[peek]!)) peek++
      if (!/[,;)\]]/.test(code[peek] ?? '')) newline()
    } else if (char === ';') {
      line += ';'
      if (parens === 0) newline()
    } else {
      line += char
    }

    last = char
    index++
  }

  newline()
  return out.join('\n')
}

/**
 * Formats minified code for reading. This is the `{}` button in the Sources viewer.
 *
 * JSON is parsed and printed with two-space indentation. JavaScript and CSS get a line break
 * after `{`, `}` and `;` with two-space indentation; strings, comments, template literals and
 * regular expressions are copied as they are. It is a fast re-indenter, not a full formatter,
 * so the output is meant for reading, not for running.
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
