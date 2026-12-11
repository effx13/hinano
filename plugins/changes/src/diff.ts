export interface DiffLine {
  type: 'same' | 'add' | 'remove' | 'gap'
  text: string
}

const CONTEXT = 2
const MAX_CELLS = 250_000

function middle(a: string[], b: string[]): DiffLine[] {
  const result: DiffLine[] = []
  if (a.length * b.length > MAX_CELLS) {
    a.forEach((text) => result.push({ type: 'remove', text }))
    b.forEach((text) => result.push({ type: 'add', text }))
    return result
  }

  const width = b.length + 1
  const lengths = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
    }
  }

  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      result.push({ type: 'same', text: a[i]! })
      i++
      j++
    } else if (
      i < a.length &&
      (j === b.length || lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)
    ) {
      result.push({ type: 'remove', text: a[i++]! })
    } else {
      result.push({ type: 'add', text: b[j++]! })
    }
  }
  return result
}

const same = (text: string): DiffLine => ({ type: 'same', text })

/** Compares two texts line by line, keeping a couple of unchanged lines around each change. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : []
  const b = after ? after.split('\n') : []
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  ) {
    end++
  }

  const all = [
    ...a.slice(0, start).map(same),
    ...middle(a.slice(start, a.length - end), b.slice(start, b.length - end)),
    ...a.slice(a.length - end).map(same),
  ]
  const near = new Set<number>()
  all.forEach((line, index) => {
    if (line.type === 'same') return
    for (let offset = -CONTEXT; offset <= CONTEXT; offset++) near.add(index + offset)
  })

  const result: DiffLine[] = []
  all.forEach((line, index) => {
    if (near.has(index)) result.push(line)
    else if (result[result.length - 1]?.type !== 'gap') result.push({ type: 'gap', text: '…' })
  })
  return result
}

/** Puts every tag of a piece of markup on its own line, so a diff of it stays short. */
export function splitMarkup(html: string): string {
  return html.replace(/></g, '>\n<')
}
