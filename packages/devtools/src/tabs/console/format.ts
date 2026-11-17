import type { RemoteObject } from '@noah/protocol'

export type Part =
  | { kind: 'text'; text: string; style?: string }
  | { kind: 'value'; value: RemoteObject }

const ALLOWED_STYLE =
  /^(?:color|background(?:-color)?|font(?:-[a-z]+)?|text-[a-z-]+|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|border(?:-[a-z-]+)?|line-height|letter-spacing|word-spacing|white-space|display)$/

export function sanitizeStyle(css: string): string {
  return css
    .split(';')
    .map((rule) => rule.trim())
    .filter((rule) => {
      const name = rule.slice(0, rule.indexOf(':')).trim().toLowerCase()
      return ALLOWED_STYLE.test(name) && !/url\s*\(/i.test(rule)
    })
    .join(';')
}

export function plainText(value: RemoteObject): string {
  if (value.type === 'string') return String(value.value)
  if (value.type === 'undefined') return 'undefined'
  if (value.subtype === 'null') return 'null'
  if ('value' in value && value.value !== undefined) return String(value.value)
  return value.unserializableValue ?? value.description ?? ''
}

function numeric(value: RemoteObject, parse: (text: string) => number): string {
  if (value.type === 'number' || value.type === 'string' || value.type === 'boolean') {
    return String(parse(String(value.value ?? value.unserializableValue)))
  }
  return 'NaN'
}

export function formatArgs(args: RemoteObject[]): Part[] {
  const [first, ...rest] = args
  if (!first) return []
  if (first.type !== 'string') return join(args)

  const template = String(first.value)
  const parts: Part[] = []
  const pattern = /%([sdifoOc%])/g
  let style: string | undefined
  let buffer = ''
  let cursor = 0
  let index = 0

  const flush = () => {
    if (buffer)
      parts.push(style ? { kind: 'text', text: buffer, style } : { kind: 'text', text: buffer })
    buffer = ''
  }

  for (let match = pattern.exec(template); match; match = pattern.exec(template)) {
    buffer += template.slice(cursor, match.index)
    cursor = pattern.lastIndex
    const spec = match[1]
    if (spec === '%') {
      buffer += '%'
      continue
    }
    const arg = rest[index]
    if (!arg) {
      buffer += match[0]
      continue
    }
    index++
    if (spec === 's') buffer += plainText(arg)
    else if (spec === 'd' || spec === 'i') buffer += numeric(arg, (text) => parseInt(text, 10))
    else if (spec === 'f') buffer += numeric(arg, parseFloat)
    else if (spec === 'c') {
      flush()
      style = arg.type === 'string' ? sanitizeStyle(String(arg.value)) : undefined
    } else {
      flush()
      parts.push({ kind: 'value', value: arg })
    }
  }
  buffer += template.slice(cursor)
  flush()
  return parts.concat(join(rest.slice(index), parts.length > 0))
}

function join(values: RemoteObject[], leading = false): Part[] {
  const parts: Part[] = []
  values.forEach((value, i) => {
    if (i > 0 || leading) parts.push({ kind: 'text', text: ' ' })
    parts.push(
      value.type === 'string'
        ? { kind: 'text', text: String(value.value) }
        : { kind: 'value', value },
    )
  })
  return parts
}

export function functionSignature(description = ''): string {
  const source = description.trim()
  const classMatch = /^class\s*([\w$]*)/.exec(source)
  if (classMatch) return `class ${classMatch[1]}`
  const fnMatch = /^(async\s+)?function\s*(\*?)\s*([\w$]*)\s*(\([^)]*\))/.exec(source)
  if (fnMatch)
    return `${fnMatch[1] ?? ''}${fnMatch[2] ?? ''}${fnMatch[3] ?? ''}${fnMatch[4] ?? '()'}`
  const arrowMatch = /^(async\s*)?(\([^)]*\)|[\w$]+)\s*=>/.exec(source)
  if (arrowMatch) return `${arrowMatch[1] ?? ''}${arrowMatch[2]} => {…}`
  const methodMatch = /^(async\s+)?([\w$]+)\s*(\([^)]*\))/.exec(source)
  if (methodMatch) return `${methodMatch[1] ?? ''}${methodMatch[2]}${methodMatch[3]}`
  return source.split('\n')[0] ?? ''
}
