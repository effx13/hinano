import type { RemoteObject } from '@hinano/protocol'

export type Part =
  | { kind: 'text'; text: string; style?: string }
  | { kind: 'value'; value: RemoteObject }

const ALLOWED_STYLE =
  /^(?:color|background(?:-color)?|font(?:-[a-z]+)?|text-[a-z-]+|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|border(?:-[a-z-]+)?|line-height|letter-spacing|word-spacing|white-space|display)$/

const SAFE_CALL =
  /(^|[\s(,*/+])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|var|calc|(?:linear|radial)-gradient)(?=\()/gi

// Once the allowed calls are reduced to bare parentheses, a name left in front of one is unsafe.
const isSafeValue = (value: string): boolean =>
  !/[\\@]|\/\*|[^\s(,*/+]\s*\(/.test(value.replace(SAFE_CALL, '$1,'))

/**
 * Filters the CSS of a `%c` console directive down to declarations that only change how the
 * text looks. Logged data can come from anywhere, so nothing in it may fetch a resource or
 * move content out of its line.
 *
 * @param css - The style argument, such as `color: red; font-weight: bold`.
 * @returns The declarations that passed, joined with `;`.
 *
 * @remarks
 * A declaration is kept when its property is on the allowlist (colors, fonts, text, spacing,
 * borders, `display`) and its value has no backslash escape, comment or `@`, and calls only color
 * functions, `var()`, `calc()`, `linear-gradient()` or `radial-gradient()`. Everything else,
 * including `url()`, `image-set()` and escaped spellings of them, drops the declaration.
 *
 * @example
 * sanitizeStyle('color: rgb(255 0 0); background: url(https://example.com/x.png)')
 * // 'color: rgb(255 0 0)'
 */
export function sanitizeStyle(css: string): string {
  return css
    .split(';')
    .map((rule) => rule.trim())
    .filter((rule) => {
      const colon = rule.indexOf(':')
      const name = rule.slice(0, colon).trim().toLowerCase()
      return colon > 0 && ALLOWED_STYLE.test(name) && isSafeValue(rule.slice(colon + 1))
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
