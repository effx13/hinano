import type { Issue } from './issues'

/**
 * Checks the markup of a document for problems Chrome lists as improvements: quirks mode, form
 * fields without `id` and `name`, and labels that belong to no field. Shadow roots and frames
 * are not searched.
 *
 * @param doc - The document.
 * @returns One issue per kind of problem, with a count and the first 10 elements that have it.
 *
 * @example
 * for (const issue of auditDocument(document)) console.log(issue.title, issue.count)
 */
export function auditDocument(doc: Document): Issue[] {
  const issues: Issue[] = []
  const add = (title: string, elements: Element[]) => {
    if (!elements.length) return
    const tags = elements.slice(0, 10).map((item) => (item.cloneNode() as Element).outerHTML)
    const element = tags.join(', ')
    issues.push({ kind: 'improvement', title, element, count: elements.length })
  }
  const all = <T extends Element>(selector: string) => Array.from(doc.querySelectorAll<T>(selector))
  const labels = all<HTMLLabelElement>('label').filter((label) => !label.control)

  if (doc.compatMode === 'BackCompat') {
    add('Page layout may be unexpected due to Quirks Mode', [doc.documentElement])
  }
  add(
    'A form field element should have an id or name attribute',
    all<HTMLInputElement>('input,select,textarea').filter(
      ({ id, name, type }) => !id && !name && !/hidden|submit|button|reset/.test(type),
    ),
  )
  add(
    'Incorrect use of <label for=FORM_ELEMENT>',
    labels.filter((label) => label.htmlFor),
  )
  add(
    'No label associated with a form field',
    labels.filter((label) => !label.htmlFor),
  )
  return issues
}
