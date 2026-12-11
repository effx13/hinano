import { beforeEach, describe, expect, it } from 'vitest'
import { diffLines } from '../src/diff'
import { parseStyle, selectorOf } from '../src/dom'
import { linesOf, titleOf, toCss } from '../src/format'
import { createJournal, isGone } from '../src/journal'
import type { Journal } from '../src/journal'
import { rulePath } from '../src/sheets'
import { watchEdits } from '../src/watch'

let journal: Journal
const $ = (selector: string) => document.querySelector(selector) as HTMLElement
const css = (element: HTMLElement, text: string) =>
  journal.editNode(element, () => (element.style.cssText = text))
const attr = (element: HTMLElement, name: string, value: string) =>
  journal.editNode(element, () => element.setAttribute(name, value))
const html = (element: HTMLElement, text: string) =>
  journal.editNode(element, () => (element.outerHTML = text))
const remove = (node: Node) => journal.editNode(node, () => node.parentNode!.removeChild(node))
const shown = () =>
  journal.list().map((change) => [
    titleOf(change),
    ...linesOf(change)
      .filter((line) => line.type === 'add' || line.type === 'remove')
      .map((line) => (line.type === 'add' ? '+' : '-') + line.text),
  ])

beforeEach(() => {
  journal = createJournal()
  localStorage.clear()
  document.body.innerHTML =
    '<main><h1 id="a" title="x" style="color: red;">Hi</h1><p>one</p><p>two</p><p>three</p></main>'
})

describe('styles and attributes', () => {
  it('collapses repeated edits and drops ones edited back', () => {
    css($('#a'), 'color: blue; top: 1px')
    css($('#a'), 'color: green; top: 1px')
    expect(shown()).toEqual([['element.style', '-color: red;', '+color: green;', '+top: 1px;']])
    css($('#a'), 'color: red')
    expect(shown()).toEqual([])
  })

  it('reverts only the edited properties, with priority', () => {
    const element = $('#a')
    element.style.cssText = 'color: red !important'
    css(element, 'color: blue')
    element.style.width = '5px'
    journal.revertAll()
    expect(element.style.getPropertyValue('color')).toBe('red')
    expect(element.style.getPropertyPriority('color')).toBe('important')
    expect(element.style.width).toBe('5px')
  })

  it('removes a style attribute that was not there', () => {
    css($('p'), 'color: blue')
    journal.revertAll()
    expect($('p').hasAttribute('style')).toBe(false)
  })

  it('tracks added, changed and removed attributes', () => {
    attr($('#a'), 'title', 'y')
    attr($('#a'), 'lang', 'en')
    expect(shown()).toEqual([
      ['Attribute title', '-title="x"', '+title="y"'],
      ['Attribute lang', '+lang="en"'],
    ])
    attr($('#a'), 'title', 'x')
    journal.revertAll()
    expect($('#a').hasAttribute('lang')).toBe(false)
    expect(shown()).toEqual([])
  })

  it('ignores page mutations between edits', () => {
    attr($('#a'), 'title', 'y')
    $('#a').setAttribute('data-page', '1')
    attr($('#a'), 'title', 'z')
    expect(shown()).toEqual([['Attribute title', '-title="x"', '+title="z"']])
  })
})

describe('text and markup', () => {
  it('tracks text', () => {
    const text = $('p').firstChild!
    journal.editNode(text, () => (text.nodeValue = 'uno'))
    expect(shown()).toEqual([['Text', '-one', '+uno']])
    journal.revertAll()
    expect($('p').textContent).toBe('one')
  })

  it('puts the original node back when an HTML edit is reverted', () => {
    const original = $('p')
    html(original, '<b>1</b><i>2</i>')
    expect(shown()[0]![0]).toBe('HTML')
    journal.revertAll()
    expect($('main').children[1]).toBe(original)
    expect($('b')).toBeNull()
  })

  it('merges later edits inside replaced markup', () => {
    html($('p'), '<p>1</p>')
    attr($('p'), 'lang', 'en')
    html($('p'), '<p>2</p>')
    expect(shown()).toEqual([['HTML', '-<p>one</p>', '+<p>2</p>']])
    html($('p'), '<p>one</p>')
    expect(shown()).toEqual([])
  })

  it('turns deleting replaced markup into a deletion', () => {
    html($('p'), '<p>1</p>')
    remove($('p'))
    expect(shown()).toEqual([['Deleted', '-<p>one</p>']])
    journal.revertAll()
    expect($('p').textContent).toBe('one')
  })

  it('absorbs earlier edits inside a node that is replaced', () => {
    const before = $('main').outerHTML
    css($('#a'), 'color: blue')
    remove($('p'))
    html($('main'), '<main>x</main>')
    expect(journal.list()).toHaveLength(1)
    journal.revertAll()
    expect($('main').outerHTML).toBe(before)
  })

  it('restores deleted siblings in order, in any revert order', () => {
    const before = document.body.innerHTML
    const orders = [
      [0, 1, 2],
      [2, 1, 0],
      [1, 0, 2],
      [1, 2, 0],
    ]
    for (const order of orders) {
      Array.from(document.querySelectorAll('p')).forEach(remove)
      const list = journal.list().slice()
      expect(list).toHaveLength(3)
      order.forEach((index) => journal.revert(list[index]!))
      expect(document.body.innerHTML).toBe(before)
    }
  })

  it('only dismisses changes whose node is gone', () => {
    attr($('#a'), 'title', 'y')
    html($('p'), '<p>new</p>')
    $('main').remove()
    expect(journal.list().every(isGone)).toBe(true)
    journal.revertAll()
    expect(journal.list()).toEqual([])
    expect(document.body.innerHTML).toBe('')
  })
})

describe('stylesheet rules', () => {
  const sheet = () => document.querySelector('style')!.sheet!
  const rule = () => sheet().cssRules[0] as CSSStyleRule
  const edit = (run: () => void) =>
    journal.editStyles(document, async () => {
      run()
    })

  beforeEach(() => {
    document.head.innerHTML = '<style>h1 { color: red; top: 1px }</style>'
    // happy-dom has no ownerNode.
    const owner = document.querySelector('style')!
    Object.defineProperty(sheet(), 'ownerNode', { get: () => (owner.isConnected ? owner : null) })
  })

  it('tracks, copies and reverts declarations', async () => {
    await edit(() => rule().style.setProperty('color', 'blue'))
    await edit(() => rule().style.setProperty('left', '2px'))
    expect(shown()).toEqual([['h1', '-color: red;', '+color: blue;', '+left: 2px;']])
    expect(journal.list()[0]!.group).toBe('<style>')
    expect(toCss(journal.list())).toBe('h1 {\n  /* color: red; */\n  color: blue;\n  left: 2px;\n}')
    journal.revertAll()
    expect(rule().style.cssText).toBe('color: red; top: 1px;')
    expect(journal.list()).toEqual([])
  })

  it('drops an edit that is undone and dismisses one whose sheet is gone', async () => {
    await edit(() => rule().style.setProperty('color', 'blue'))
    await edit(() => rule().style.setProperty('color', 'red'))
    expect(journal.list()).toEqual([])
    await edit(() => rule().style.setProperty('color', 'blue'))
    document.querySelector('style')!.remove()
    expect(isGone(journal.list()[0]!)).toBe(true)
  })

  it('tracks element styles edited by the same command, with normalized text', async () => {
    $('#a').setAttribute('style', 'color:red')
    await edit(() => ($('#a').style.cssText = 'color: red; top: 2px'))
    expect(shown()).toEqual([['element.style', '+top: 2px;']])
    journal.revertAll()
    expect($('#a').style.cssText).toBe('color: red;')
  })

  it('writes the at-rules around a rule', async () => {
    const inner = { selectorText: 'b', style: rule().style, parentStyleSheet: sheet() }
    const media = { cssText: '@media (min-width: 1px) {\n b { } \n}', parentRule: null }
    const nested = Object.assign(inner, { parentRule: media }) as unknown as CSSStyleRule
    expect(rulePath(nested)).toEqual(['@media (min-width: 1px)', 'b'])
  })

  it('watches CSS edit commands of any name', async () => {
    const session = { send: async () => ({}) } as never as Parameters<typeof watchEdits>[0]
    const agent = {
      call: async () => void rule().style.setProperty('color', 'blue'),
      getObject: () => undefined,
      register: () => '1',
      release() {},
      target: globalThis,
    }
    const stop = watchEdits(session, agent, journal)
    const params = { edits: [] }
    await (session.send as (...args: unknown[]) => Promise<unknown>)('CSS.setStyleTexts', params)
    expect(shown()).toEqual([['h1', '-color: red;', '+color: blue;']])
    stop()
  })
})

describe('output', () => {
  it('copies styles as CSS and the rest as comments', () => {
    css($('#a'), 'color: blue')
    attr($('#a'), 'title', '*/')
    expect(toCss(journal.list())).toBe(
      '#a {\n  /* color: red; */\n  color: blue;\n}\n\n' +
        '/*\nh1#a: Attribute title\n- title="x"\n+ title="*\\/"\n*/',
    )
  })

  it('builds unique selectors', () => {
    const third = document.querySelectorAll('p')[2]!
    expect(selectorOf(third)).toBe('main > p:nth-of-type(3)')
    expect(Array.from(document.querySelectorAll(selectorOf(third)))).toEqual([third])
  })

  it('parses declarations with semicolons inside values', () => {
    expect(Array.from(parseStyle('background: url("a;b"); color: red; mask: url(d;e)'))).toEqual([
      ['background', 'url("a;b")'],
      ['color', 'red'],
      ['mask', 'url(d;e)'],
    ])
  })

  it('keeps context around changed lines', () => {
    const types = diffLines('1\n2\n3\n4\n5\n6', '1\n2\n3\n4\nx\n6').map((line) => line.type)
    expect(types).toEqual(['gap', 'same', 'same', 'remove', 'add', 'same'])
  })
})

describe('watchEdits', () => {
  it('records edit commands, leaves others alone and restores send', async () => {
    const sent: string[] = []
    const send = async (method: string) => void sent.push(method)
    const session = { send } as never as Parameters<typeof watchEdits>[0]
    const call = async (method: string, params: Record<string, unknown>) => {
      if (method === 'DOM.resolveNode') return { object: { objectId: '1' } }
      if (method === 'DOM.setAttributeValue') $('#a').setAttribute('title', String(params.value))
      if (method === 'DOMStorage.clear') localStorage.clear()
      return {}
    }
    const agent = {
      call,
      getObject: () => $('#a'),
      register: () => '1',
      release() {},
      target: globalThis,
    }
    const stop = watchEdits(session, agent, journal)
    localStorage.setItem('k', 'v')
    await session.send('DOM.setAttributeValue', { nodeId: 1, name: 'title', value: 'y' })
    await session.send('DOMStorage.clear', { storageId: { isLocalStorage: true } })
    await session.send('DOM.enable', {})
    expect(sent).toEqual(['DOM.enable'])
    expect(shown()).toEqual([
      ['Attribute title', '-title="x"', '+title="y"'],
      ['k', '-k: v'],
    ])
    journal.revertAll()
    expect(localStorage.getItem('k')).toBe('v')
    stop()
    expect(session.send).toBe(send)
  })
})
