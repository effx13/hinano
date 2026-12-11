import { afterEach, describe, expect, it } from 'vitest'
import { auditDocument } from '../src/audit'
import { createIssueStore } from '../src/issues'

afterEach(() => {
  document.body.replaceChildren()
})

function audit(html: string) {
  document.body.innerHTML = html
  for (const label of document.querySelectorAll('label')) {
    const control = label.htmlFor
      ? document.getElementById(label.htmlFor)
      : label.querySelector('input')
    Object.defineProperty(label, 'control', { value: control, configurable: true })
  }
  return Object.fromEntries(
    auditDocument(document).map((issue) => [issue.title, [issue.count, issue.element]]),
  )
}

describe('auditDocument', () => {
  it('finds fields without id and name, and labels without a field', () => {
    expect(
      audit(`
        <input class="a"><input class="b"><input id="ok"><select name="ok"></select>
        <input type="hidden"><input type="submit"><button></button>
        <label for="ok">Good</label><label><input name="inner"></label>
        <label for="gone">Bad</label><label class="lone">Bad</label>
      `),
    ).toEqual({
      'A form field element should have an id or name attribute': [
        2,
        '<input class="a">, <input class="b">',
      ],
      'Incorrect use of <label for=FORM_ELEMENT>': [1, '<label for="gone"></label>'],
      'No label associated with a form field': [1, '<label class="lone"></label>'],
    })
  })

  it('finds quirks mode, and nothing on a clean page', () => {
    expect(audit('<label for="x">X</label><input id="x">')).toEqual({})
    Object.defineProperty(document, 'compatMode', { value: 'BackCompat', configurable: true })
    expect(Object.keys(audit(''))).toEqual(['Page layout may be unexpected due to Quirks Mode'])
    delete (document as { compatMode?: string }).compatMode
  })

  it('does not count the same elements again when repeated', () => {
    const store = createIssueStore()
    const check = (html: string) => {
      audit(html)
      return auditDocument(document).map((issue) => store.add(issue))
    }
    expect(check('<input>')).toEqual([true])
    expect(check('<input>')).toEqual([false])
    expect(check('<input><input class="b">')).toEqual([true])
    expect(store.list()).toMatchObject([{ count: 2, element: '<input>, <input class="b">' }])
  })
})
