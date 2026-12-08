import { createAgent, runtimeDomain } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { DOMNode, EventName, ProtocolEvents, Session } from '@hinano/protocol'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elementsDomain } from '../src/agent'
import { MAX_CHILDREN } from '../src/page/nodes'
import { parseAttributes } from '../src/page/attributes'
import { parseDeclarations, specificity } from '../src/page/css'

let agent: Agent
let session: Session
let events: Array<{ method: EventName; params: unknown }>

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

function of<E extends EventName>(method: E): Array<ProtocolEvents[E]> {
  return events.filter((event) => event.method === method).map((event) => event.params as never)
}

function find(node: DOMNode, predicate: (node: DOMNode) => boolean): DOMNode | undefined {
  if (predicate(node)) return node
  for (const child of [...(node.shadowRoots ?? []), ...(node.children ?? [])]) {
    const found = find(child, predicate)
    if (found) return found
  }
  return undefined
}

const byId = (id: string) => (node: DOMNode) =>
  !!node.attributes && node.attributes.indexOf('id') % 2 === 0 && node.attributes.includes(id)

async function open() {
  await session.send('DOM.enable', {})
  await session.send('Overlay.enable', {})
  const { root } = await session.send('DOM.getDocument', { depth: 3 })
  return root
}

beforeEach(() => {
  document.head.innerHTML = '<style>#main { color: red } .item { margin: 0 !important }</style>'
  document.body.innerHTML = `
    <main id="main" class="app">
      <p id="text">hello</p>
      <ul id="list"><li class="item">a</li><li class="item">b</li></ul>
      <hinano-devtools></hinano-devtools>
    </main>`
  agent = createAgent({ domains: [runtimeDomain, elementsDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  session = createSession(client)
  events = []
  const record = (method: EventName) =>
    session.on(method, (params: unknown) => events.push({ method, params }))
  ;(
    [
      'DOM.setChildNodes',
      'DOM.childNodeInserted',
      'DOM.childNodeRemoved',
      'DOM.childNodeCountUpdated',
      'DOM.attributeModified',
      'DOM.attributeRemoved',
      'DOM.characterDataModified',
      'Overlay.inspectNodeRequested',
    ] as EventName[]
  ).forEach(record)
})

afterEach(() => {
  agent.dispose()
  document.body.innerHTML = ''
})

describe('elements agent', () => {
  it('describes the document lazily with stable ids', async () => {
    const root = await open()
    expect(root.nodeType).toBe(9)

    const main = find(root, byId('main'))!
    expect(main.localName).toBe('main')
    expect(main.attributes).toEqual(['id', 'main', 'class', 'app'])
    expect(main.childNodeCount).toBe(2)
    expect(main.children).toBeUndefined()

    const again = await session.send('DOM.getDocument', { depth: 3 })
    expect(find(again.root, byId('main'))!.nodeId).toBe(main.nodeId)
  })

  it('hides hinano hosts and whitespace text', async () => {
    const root = await open()
    const main = find(root, byId('main'))!
    await session.send('DOM.requestChildNodes', { nodeId: main.nodeId })
    const [set] = of('DOM.setChildNodes')
    expect(set!.nodes.map((node) => node.localName)).toEqual(['p', 'ul'])
    expect(set!.nodes[0]!.children?.[0]?.nodeValue).toBe('hello')
  })

  it('caps children and pages the rest', async () => {
    const big = document.createElement('div')
    big.id = 'big'
    for (let index = 0; index < MAX_CHILDREN + 20; index++) big.append(document.createElement('i'))
    document.body.append(big)

    const root = await open()
    const node = find(root, byId('big'))!
    expect(node.childNodeCount).toBe(MAX_CHILDREN + 20)

    await session.send('DOM.requestChildNodes', { nodeId: node.nodeId })
    expect(of('DOM.setChildNodes')[0]!.nodes).toHaveLength(MAX_CHILDREN)

    await session.send('DOM.requestChildNodes', { nodeId: node.nodeId, limit: 1000 })
    expect(of('DOM.setChildNodes')[1]!.nodes).toHaveLength(MAX_CHILDREN + 20)
  })

  it('pushes the path of a node beyond the child cap', async () => {
    const big = document.createElement('div')
    for (let index = 0; index < MAX_CHILDREN + 5; index++) big.append(document.createElement('i'))
    const last = document.createElement('b')
    big.append(last)
    document.body.append(big)
    ;(window as unknown as { lastNode: Node }).lastNode = last

    await open()
    const { result } = await session.send('Runtime.evaluate', { expression: 'lastNode' })
    const { nodeId } = await session.send('DOM.requestNode', { objectId: result.objectId! })

    const sets = of('DOM.setChildNodes')
    const lastSet = sets[sets.length - 1]!
    expect(lastSet.nodes).toHaveLength(MAX_CHILDREN + 6)
    expect(lastSet.nodes[lastSet.nodes.length - 1]!.nodeId).toBe(nodeId)
  })

  it('resolves nodes for a frontend that never asked for the document', async () => {
    await session.send('DOM.enable', {})
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'document.querySelector("#text")',
    })
    const { nodeId } = await session.send('DOM.requestNode', { objectId: result.objectId! })
    expect(nodeId).toBeGreaterThan(0)
    await expect(session.send('Overlay.highlightNode', { nodeId })).resolves.toEqual({})
  })

  it('reports mutations only for nodes the frontend has seen', async () => {
    const root = await open()
    const list = find(root, byId('main'))!
    await session.send('DOM.requestChildNodes', { nodeId: list.nodeId })
    const ul = of('DOM.setChildNodes')[0]!.nodes[1]!
    await session.send('DOM.requestChildNodes', { nodeId: ul.nodeId })
    events = []

    const element = document.getElementById('list')!
    element.setAttribute('data-x', '1')
    element.append(document.createElement('li'))
    element.firstElementChild!.remove()
    document.getElementById('text')!.title = 'unseen parent is fine'
    const section = document.createElement('section')
    const hidden = section.appendChild(document.createElement('span'))
    document.head.append(section)
    hidden.setAttribute('data-hidden', '1')
    await settle()

    expect(of('DOM.attributeModified')).toEqual([
      { nodeId: ul.nodeId, name: 'data-x', value: '1' },
      expect.objectContaining({ name: 'title' }),
    ])
    expect(of('DOM.childNodeRemoved')).toHaveLength(1)
    const [inserted] = of('DOM.childNodeInserted')
    expect(inserted!.parentNodeId).toBe(ul.nodeId)
    expect(inserted!.node.localName).toBe('li')
    expect(events.some((event) => JSON.stringify(event).includes('data-hidden'))).toBe(false)
  })

  it('reports child count changes for collapsed nodes and text edits', async () => {
    const root = await open()
    const main = find(root, byId('main'))!
    await session.send('DOM.requestChildNodes', { nodeId: main.nodeId })
    const p = of('DOM.setChildNodes')[0]!.nodes[0]!
    const ul = of('DOM.setChildNodes')[0]!.nodes[1]!
    events = []

    document.getElementById('list')!.append(document.createElement('li'))
    document.getElementById('text')!.firstChild!.nodeValue = 'changed'
    await settle()

    expect(of('DOM.childNodeCountUpdated')).toEqual([{ nodeId: ul.nodeId, childNodeCount: 3 }])
    expect(of('DOM.characterDataModified')).toEqual([
      { nodeId: p.children![0]!.nodeId, characterData: 'changed' },
    ])
  })

  it('edits attributes, text, html and removes nodes', async () => {
    const root = await open()
    const main = find(root, byId('main'))!
    await session.send('DOM.requestChildNodes', { nodeId: main.nodeId })
    const [p, ul] = of('DOM.setChildNodes')[0]!.nodes
    events = []

    await session.send('DOM.setAttributeValue', { nodeId: p!.nodeId, name: 'title', value: 't' })
    expect(document.getElementById('text')!.title).toBe('t')
    expect(of('DOM.attributeModified')).toHaveLength(1)

    await session.send('DOM.setAttributesAsText', {
      nodeId: p!.nodeId,
      name: 'title',
      text: 'data-a="1 &amp; 2" hidden',
    })
    const text = document.getElementById('text')!
    expect(text.hasAttribute('title')).toBe(false)
    expect(text.getAttribute('data-a')).toBe('1 & 2')
    expect(text.hasAttribute('hidden')).toBe(true)

    await session.send('DOM.removeAttribute', { nodeId: p!.nodeId, name: 'hidden' })
    expect(text.hasAttribute('hidden')).toBe(false)

    await session.send('DOM.setNodeValue', { nodeId: p!.children![0]!.nodeId, value: 'bye' })
    expect(text.textContent).toBe('bye')

    const { outerHTML } = await session.send('DOM.getOuterHTML', { nodeId: ul!.nodeId })
    expect(outerHTML).toContain('<li class="item">a</li>')

    await session.send('DOM.setOuterHTML', { nodeId: ul!.nodeId, outerHTML: '<ol id="ol"></ol>' })
    expect(document.getElementById('ol')).not.toBeNull()
    await tick()
    expect(of('DOM.childNodeRemoved').map((event) => event.nodeId)).toContain(ul!.nodeId)

    await session.send('DOM.removeNode', { nodeId: p!.nodeId })
    expect(document.getElementById('text')).toBeNull()
  })

  it('searches by selector and text', async () => {
    await open()
    const bySelector = await session.send('DOM.performSearch', { query: 'li.item' })
    expect(bySelector.resultCount).toBe(2)
    const { nodeIds } = await session.send('DOM.getSearchResults', {
      searchId: bySelector.searchId,
      fromIndex: 0,
      toIndex: 2,
    })
    expect(nodeIds.every((id) => id > 0)).toBe(true)

    const byText = await session.send('DOM.performSearch', { query: 'hello' })
    expect(byText.resultCount).toBe(1)
  })

  it('resolves nodes and exposes $0', async () => {
    const root = await open()
    const main = find(root, byId('main'))!
    const { object } = await session.send('DOM.resolveNode', { nodeId: main.nodeId })
    expect(object.subtype).toBe('node')

    const { nodeId } = await session.send('DOM.requestNode', { objectId: object.objectId! })
    expect(nodeId).toBe(main.nodeId)

    await session.send('DOM.setInspectedNode', { nodeId: main.nodeId })
    const { result } = await session.send('Runtime.evaluate', { expression: '$0.id' })
    expect(result.value).toBe('main')
    expect(Object.keys(window)).not.toContain('$0')

    agent.dispose()
    expect('$0' in window).toBe(false)
  })

  it('reads inline styles and sets them through the CSSOM', async () => {
    const root = await open()
    const main = find(root, byId('main'))!
    await session.send('CSS.setInlineStyle', { nodeId: main.nodeId, text: 'color: blue' })
    expect(document.getElementById('main')!.style.color).toBe('blue')

    const { inlineStyle } = await session.send('CSS.getMatchedStylesForNode', {
      nodeId: main.nodeId,
    })
    expect(inlineStyle).toEqual([{ name: 'color', value: 'blue' }])
  })
})

describe('helpers', () => {
  it('parses attribute text', () => {
    expect(parseAttributes(`a="1" b='two words' c=3 d`)).toEqual([
      ['a', '1'],
      ['b', 'two words'],
      ['c', '3'],
      ['d', ''],
    ])
  })

  it('parses declarations with nested values', () => {
    expect(parseDeclarations('background: url("a;b") ; color: red !important')).toEqual([
      { name: 'background', value: 'url("a;b")' },
      { name: 'color', value: 'red', important: true },
    ])
  })

  it('orders specificity', () => {
    expect(specificity('#a')).toBeGreaterThan(specificity('.a.b.c'))
    expect(specificity('.a')).toBeGreaterThan(specificity('div p'))
    expect(specificity(':where(#a) p')).toBe(specificity('p'))
  })
})
