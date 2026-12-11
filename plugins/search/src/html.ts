export interface DocumentText {
  text: string
  /** The element whose markup contains the character at `offset`. */
  elementAt(offset: number): Element | undefined
}

const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/
const RAW = /^(?:script|style|xmp|iframe|noembed|noframes|noscript|plaintext)$/
const OWN = /^hinano-/

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  ' ': '&nbsp;',
}
const escapeText = (text: string) => text.replace(/[&<> ]/g, (char) => ESCAPES[char]!)
const escapeAttribute = (text: string) => text.replace(/[&" ]/g, (char) => ESCAPES[char]!)

/**
 * Writes out the live document as HTML, remembering which element each part came from. hinano's
 * own elements are left out, and so is the text of `<script>` and `<style>`, which are searched
 * as files of their own.
 */
export function documentText(doc: Document): DocumentText {
  let text = doc.doctype ? `<!doctype ${doc.doctype.name}>\n` : ''
  const offsets: number[] = []
  const owners: Element[] = []

  const mark = (element: Element) => {
    offsets.push(text.length)
    owners.push(element)
  }

  const write = (node: Node) => {
    if (node.nodeType === 3) {
      const raw = RAW.test((node.parentNode as Element).localName ?? '')
      text += raw ? node.nodeValue! : escapeText(node.nodeValue!)
    } else if (node.nodeType === 8) text += `<!--${node.nodeValue}-->`
    if (node.nodeType !== 1) return

    const element = node as Element
    const name = element.localName
    if (OWN.test(name)) return
    mark(element)
    text += `<${name}`
    for (const { name: key, value } of Array.from(element.attributes)) {
      text += ` ${key}="${escapeAttribute(value)}"`
    }
    text += '>'
    if (VOID.test(name)) return

    const content = name === 'template' ? (element as HTMLTemplateElement).content : element
    if (name === 'script' || name === 'style') {
      text += (element.textContent ?? '').replace(/[^\n]+/g, '')
    } else {
      for (let child = content.firstChild; child; child = child.nextSibling) {
        write(child)
        if (child.nodeType === 1) mark(element)
      }
    }
    text += `</${name}>`
  }

  write(doc.documentElement)

  return {
    text,
    elementAt(offset) {
      let low = 0
      let high = offsets.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (offsets[middle]! <= offset) low = middle + 1
        else high = middle
      }
      return owners[low - 1]
    },
  }
}
