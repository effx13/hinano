import type { Session } from '@hinano/protocol'

export interface CompletionQuery {
  base: string
  prefix: string
}

const KEYWORDS = [
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'in',
  'instanceof',
  'let',
  'new',
  'null',
  'return',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'yield',
]

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/
const GROUP = 'completion'

export function parseCompletionQuery(text: string): CompletionQuery | null {
  const match = /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\.)?([A-Za-z_$][\w$]*)?$/.exec(text)
  if (!match || (!match[1] && !match[2])) return null
  if (/[\w$.'"`\])]$/.test(text.slice(0, match.index))) return null
  return { base: match[1] ? match[1].slice(0, -1) : '', prefix: match[2] ?? '' }
}

export function createCompleter(session: Session) {
  const cache = new Map<string, Promise<string[]>>()

  const namesOf = (base: string): Promise<string[]> => {
    let names = cache.get(base)
    if (!names) {
      names = fetchNames(session, base)
      cache.set(base, names)
    }
    return names
  }

  return {
    async complete(query: CompletionQuery): Promise<string[]> {
      const names = await namesOf(query.base)
      const pool = query.base ? names : names.concat(KEYWORDS)
      const lower = query.prefix.toLowerCase()
      const matches = pool.filter(
        (name) => name !== query.prefix && name.toLowerCase().startsWith(lower),
      )
      const unique = Array.from(new Set(matches))
      return unique.sort((a, b) => {
        const aExact = a.startsWith(query.prefix) ? 0 : 1
        const bExact = b.startsWith(query.prefix) ? 0 : 1
        const internal = Number(a.startsWith('__')) - Number(b.startsWith('__'))
        return aExact - bExact || internal || a.localeCompare(b)
      })
    },
    reset() {
      cache.clear()
    },
  }
}

async function fetchNames(session: Session, base: string): Promise<string[]> {
  try {
    const { result, exceptionDetails } = await session.send('Runtime.evaluate', {
      expression: base ? `Object(${base})` : 'globalThis',
      objectGroup: GROUP,
      silent: true,
    })
    if (exceptionDetails || !result.objectId) return []
    const { result: properties } = await session.send('Runtime.getProperties', {
      objectId: result.objectId,
      ownProperties: false,
    })
    return properties.map((property) => property.name).filter((name) => IDENTIFIER.test(name))
  } catch {
    return []
  } finally {
    void session.send('Runtime.releaseObjectGroup', { objectGroup: GROUP })
  }
}
