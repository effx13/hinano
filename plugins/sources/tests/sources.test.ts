import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { afterEach, describe, expect, it } from 'vitest'
import { MAX_CONTENT, sourcesDomain } from '../src/agent'
import { findAll } from '../src/file-view'
import { prettyPrint } from '../src/pretty'
import { groupResources, resourceLabel } from '../src/tree'

let agent: Agent | undefined

afterEach(() => {
  agent?.dispose()
  agent = undefined
  document.head.replaceChildren()
})

function setup() {
  agent = createAgent({ domains: [sourcesDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  return createSession(client)
}

function addInline(tag: 'script' | 'style', text: string, type?: string) {
  const element = document.createElement(tag)
  if (type) element.setAttribute('type', type)
  element.textContent = text
  document.head.append(element)
}

describe('sources agent', () => {
  it('lists the document and inline scripts and styles', async () => {
    addInline('script', 'window.answer = 42', 'text/plain')
    addInline('style', 'body { color: red }')
    const { frameTree } = await setup().send('Page.getResourceTree', {})
    const ids = frameTree.resources.map((resource) => resource.id)

    expect(ids).toContain('document')
    expect(ids).toContain('inline-script:0')
    expect(ids).toContain('inline-style:0')
    expect(frameTree.resources.find((resource) => resource.id === 'inline-script:0')).toMatchObject(
      {
        type: 'Script',
        inline: true,
        contentSize: 18,
      },
    )
  })

  it('reads inline content and caps large content', async () => {
    addInline('style', 'a { b: c }')
    addInline('script', 'x'.repeat(MAX_CONTENT + 10), 'text/plain')
    const session = setup()

    expect(await session.send('Page.getResourceContent', { id: 'inline-style:0' })).toEqual({
      content: 'a { b: c }',
      base64Encoded: false,
    })
    const big = await session.send('Page.getResourceContent', { id: 'inline-script:0' })
    expect(big.content.length).toBe(MAX_CONTENT)
    expect(big.truncated).toBe(true)
    await expect(session.send('Page.getResourceContent', { id: 'inline-style:9' })).rejects.toThrow(
      'no longer in the page',
    )
  })
})

describe('sources helpers', () => {
  it('pretty prints minified JavaScript, CSS and JSON', () => {
    expect(prettyPrint('function a(b){if(b){return "}{;"}for(;;){x()}}', 'js')).toBe(
      [
        'function a(b) {',
        '  if(b) {',
        '    return "}{;"',
        '  }',
        '  for(;;) {',
        '    x()',
        '  }',
        '}',
      ].join('\n'),
    )
    expect(prettyPrint('a{color:red;background:url(data:x;y)}b{c:d}', 'css')).toBe(
      ['a {', '  color:red;', '  background:url(data:x;y)', '}', 'b {', '  c:d', '}'].join('\n'),
    )
    expect(prettyPrint('{"a":[1,2]}', 'json')).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}')
    expect(prettyPrint('{bad', 'json')).toBe('{bad')
  })

  it('keeps regular expressions intact', () => {
    expect(prettyPrint('var r=/[;{]/g;f()', 'js')).toBe('var r=/[;{]/g;\nf()')
  })

  it('finds every match case-insensitively', () => {
    expect(findAll('Foo foo FOO', 'foo')).toEqual([0, 4, 8])
    expect(findAll('aaaa', 'aa')).toEqual([0, 2])
    expect(findAll('abc', '')).toEqual([])
  })

  it('groups resources with the page origin first', () => {
    const groups = groupResources(
      [
        {
          id: 'url:https://cdn.test/lib.js',
          url: 'https://cdn.test/lib.js',
          type: 'Script',
          mimeType: '',
        },
        {
          id: 'url:https://app.test/b/z.css',
          url: 'https://app.test/b/z.css',
          type: 'Stylesheet',
          mimeType: '',
        },
        {
          id: 'url:https://app.test/a.js',
          url: 'https://app.test/a.js',
          type: 'Script',
          mimeType: '',
        },
        {
          id: 'inline-script:0',
          url: 'https://app.test/',
          type: 'Script',
          mimeType: '',
          inline: true,
        },
      ],
      'https://app.test',
    )
    expect(groups.map((group) => group.origin)).toEqual([
      'https://app.test',
      'Inline',
      'https://cdn.test',
    ])
    expect(groups[0]!.items.map(resourceLabel)).toEqual(['a.js', 'z.css'])
    expect(resourceLabel(groups[1]!.items[0]!)).toBe('<script> #1')
  })
})
