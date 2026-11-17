const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decode(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : +body.slice(1)
      return Number.isFinite(code) ? String.fromCodePoint(code) : entity
    }
    return ENTITIES[body.toLowerCase()] ?? entity
  })
}

/**
 * Parses attribute text such as `id="a" hidden data-x='1'` without the HTML parser, so it
 * also works on pages that enforce Trusted Types.
 */
export function parseAttributes(text: string): Array<[string, string]> {
  const result: Array<[string, string]> = []
  for (const match of text.matchAll(ATTRIBUTE)) {
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    result.push([match[1]!, decode(value)])
  }
  return result
}

/** Sets an attribute, routing `style` through the CSSOM so a strict CSP does not block it. */
export function setAttribute(element: Element, name: string, value: string): void {
  const style = (element as HTMLElement).style
  if (name.toLowerCase() === 'style' && style) style.cssText = value
  else element.setAttribute(name, value)
}
