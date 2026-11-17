/** Shortens function source to a signature such as `async load(url)` or `(a, b) => {…}`. */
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
