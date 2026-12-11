const DECLARATION = /^(?:let|const|var)\s+(?=[\w$]+\s*=)/gm

const AsyncFunction = /* @__PURE__ */ (() => (async () => {}).constructor)() as FunctionConstructor

function compiles(constructor: FunctionConstructor, body: string): boolean {
  try {
    return !!constructor(body)
  } catch {
    return false
  }
}

/**
 * Rewrites code that uses top-level `await`, which `eval` cannot run, into a call to an async
 * function. Declarations at the start of a line become assignments, so their variables are still
 * there for the next command.
 *
 * @param code - Code as typed at the prompt.
 * @returns The code to evaluate. Code without top-level `await` comes back unchanged.
 *
 * @example
 * wrapAwait('const r = await fetch("/api")') // '(async()=>(r = await fetch("/api")))()'
 */
export function wrapAwait(code: string): string {
  if (!/\bawait\b/.test(code) || compiles(Function, code)) return code
  const source = code.replace(DECLARATION, '')
  const expression = `(${source.replace(/;\s*$/, '')}\n)`
  const body = compiles(AsyncFunction, `return${expression}`) ? expression : `{${source}\n}`
  return `(async()=>${body})()`
}

const STRING = /(['"`])(?:\\[^]|(?!\1)[^\\])*\1/g

/**
 * Tells whether code still has an open bracket or template, so that Enter
 * should start a new line instead of running it.
 *
 * @param code - Code as typed at the prompt.
 * @returns `true` while something is left open.
 *
 * @example
 * isIncomplete('function f() {') // true
 * isIncomplete('f("{")') // false
 */
export function isIncomplete(code: string): boolean {
  if (compiles(AsyncFunction, code)) return false
  const rest = code.replace(STRING, '')
  return rest.includes('`') || rest.split(/[([{]/).length > rest.split(/[)\]}]/).length
}
