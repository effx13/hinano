/**
 * Shortens the source text of a function to a one-line signature, the way the
 * console labels function values.
 *
 * Recognizes classes (`class Foo`), function declarations and expressions
 * including `async` and generator functions (`async load(url)`, `*items()`),
 * arrow functions (`(a, b) => {…}`) and method shorthand (`save(data)`).
 * Anything else falls back to the first line of the source. Parameter lists
 * that contain parentheses, such as default values with calls, may be cut
 * short.
 *
 * @param description - Function source as produced by
 * `Function.prototype.toString`, usually `RemoteObject.description` of a value
 * whose `type` is `'function'`. Defaults to an empty string, so a missing
 * description is safe to pass.
 * @returns The shortened signature, or an empty string for empty input.
 *
 * @example
 * functionSignature('async function load(url) { return fetch(url) }') // 'async load(url)'
 * functionSignature('(a, b) => a + b') // '(a, b) => {…}'
 * functionSignature('class Store extends Base {}') // 'class Store'
 */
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
