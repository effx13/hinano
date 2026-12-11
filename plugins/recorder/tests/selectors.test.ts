import { afterEach, describe, expect, it } from 'vitest'
import { nameOf, parseAria, query, resolve, roleOf, selectorsFor } from '../src/selectors'

const page = (html: string) => {
  document.body.innerHTML = html
}
const $ = (selector: string) => document.querySelector(selector)!

afterEach(() => page(''))

describe('selectorsFor', () => {
  it('lists role and name, test id, id, path and text', () => {
    page('<main><button id="save" data-testid="save-btn">Save <b>all</b></button></main>')
    expect(selectorsFor($('button'))).toEqual([
      ['aria/Save all[role="button"]'],
      ['[data-testid="save-btn"]'],
      ['#save'],
      ['text/Save all'],
    ])
  })

  it('leaves out selectors that match several elements', () => {
    page(`<ul><li><button data-testid="x">Delete</button></li>
      <li><button data-testid="x">Delete</button></li></ul>`)
    const selectors = selectorsFor(document.querySelectorAll('button')[1]!)
    expect(selectors).toEqual([['body > ul > li:nth-of-type(2) > button']])
    expect(resolve(document, selectors)).toBe(document.querySelectorAll('button')[1])
  })

  it('skips generated ids and anchors paths at stable ones', () => {
    page('<div id="list"><p><i></i></p><p id=":r1:"><i></i></p></div><p><i></i></p>')
    expect(selectorsFor($('#list p:nth-of-type(2) i'))).toEqual([['#list > p:nth-of-type(2) > i']])
    page('<i></i><p><i></i></p><div id="list"><p><i></i></p></div>')
    expect(selectorsFor($('#list i'))).toEqual([['#list > p > i']])
  })

  it('escapes ids, attributes and names', () => {
    page(`<button id="1.a b" data-testid='a"]\\b'>It's "x"</button><button>y</button>`)
    const button = $('button')
    for (const selector of selectorsFor(button)) {
      expect(resolve(document, [selector])).toBe(button)
    }
  })

  it('walks into open shadow roots', () => {
    page('<x-app></x-app><x-app id="second"></x-app>')
    const host = $('#second')
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<button>Go</button><input name="q">'
    const button = root.querySelector('button')!
    expect(selectorsFor(button)[0]).toEqual(['#second', 'aria/Go[role="button"]'])
    for (const selector of selectorsFor(button)) {
      expect(resolve(document, [selector])).toBe(button)
    }
  })

  it('does not use the contents of fields as text', () => {
    page('<textarea>secret words</textarea>')
    expect(JSON.stringify(selectorsFor($('textarea')))).not.toContain('secret')
  })
})

describe('resolve', () => {
  it('prefers a unique match over the first match of an earlier selector', () => {
    page('<a href="#">Go</a><a href="#" id="two">Go</a>')
    expect(resolve(document, [['aria/Go[role="link"]'], ['#two']])).toBe($('#two'))
    expect(resolve(document, [['aria/Go[role="link"]']])).toBe($('a'))
  })

  it('prefers usable elements, and falls back to others', () => {
    page('<b class="x"></b><i class="x"></i>')
    expect(resolve(document, [['.x']], (el) => el.localName === 'i')).toBe($('i'))
    expect(resolve(document, [['.x']], () => false)).toBe($('b'))
  })

  it('ignores invalid selectors and hinano', () => {
    page('<hinano-devtools class="x"></hinano-devtools><p class="x">t</p>')
    expect(resolve(document, [['p[['], ['.x']])).toBe($('p'))
    expect(query(document, 'p[[')).toEqual([])
  })

  it('finds the innermost element with a text', () => {
    page('<div><p>Hello <b>big   world</b></p></div>')
    expect(query(document, 'text/big world')).toEqual([$('b')])
    expect(query(document, 'text/Hello big world')).toEqual([$('p')])
  })
})

describe('roles and names', () => {
  it('names fields after their label', () => {
    page(`<label for="a">E-mail <input id="b"></label><input id="a" type="email">
      <input id="c" placeholder="Search" type="search"><input id="d" type="submit" value="Send">
      <span id="t">Total</span><input id="e" aria-labelledby="t" type="range">`)
    expect([roleOf($('#a')), nameOf($('#a'))]).toEqual(['textbox', 'E-mail'])
    expect([roleOf($('#c')), nameOf($('#c'))]).toEqual(['searchbox', 'Search'])
    expect([roleOf($('#d')), nameOf($('#d'))]).toEqual(['button', 'Send'])
    expect([roleOf($('#e')), nameOf($('#e'))]).toEqual(['slider', 'Total'])
  })

  it('gives password fields no role', () => {
    page('<input type="password">')
    expect(roleOf($('input'))).toBe('')
  })

  it('reads aria selectors', () => {
    expect(parseAria('aria/Save[role="button"]')).toEqual({ name: 'Save', role: 'button' })
    expect(parseAria('aria/[1] Save')).toEqual({ name: '[1] Save', role: undefined })
  })
})
