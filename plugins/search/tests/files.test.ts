import type { PluginContext } from '@hinano/plugin-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listFiles, ownFiles } from '../src/files'
import { documentText } from '../src/html'
import { createReader } from '../src/reader'

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

const context = (resources: unknown[] | undefined, requests: unknown[] = []) =>
  ({
    session: {
      send: async () => {
        if (!resources) throw new Error('Unknown method')
        return { frameTree: { resources } }
      },
    },
    services: {
      get: () => ({
        list: () => requests,
        getResponseBody: async (id: string) =>
          id === 'gone'
            ? Promise.reject(new Error())
            : { body: `body ${id}`, base64Encoded: false },
      }),
    },
  }) as unknown as Pick<PluginContext, 'session' | 'services'>

const reader = { read: async (url: string) => `text of ${url}` }

describe('documentText', () => {
  it('writes the document like outerHTML and finds elements by offset', () => {
    const doc = parse(
      '<!doctype html><html><head><meta charset="utf-8"></head><body class="a&quot;b"><p id="p">1 &lt; 2<br><b>bold</b> tail</p><!--note--></body></html>',
    )
    const { text, elementAt } = documentText(doc)
    expect(text).toContain(
      '<body class="a&quot;b"><p id="p">1 &lt; 2<br><b>bold</b> tail</p><!--note-->',
    )
    expect(elementAt(text.indexOf('bold'))!.localName).toBe('b')
    expect(elementAt(text.indexOf('tail'))!.id).toBe('p')
    expect(elementAt(text.indexOf('note'))!.localName).toBe('body')
    expect(elementAt(text.indexOf('charset'))!.localName).toBe('meta')
  })

  it('leaves out hinano and the text of scripts and styles, keeping line breaks', () => {
    const doc = parse('<script>one\ntwo</script><style>three</style><p>x</p>')
    doc.documentElement.append(doc.createElement('hinano-devtools'))
    const { text } = documentText(doc)
    expect(text).not.toMatch(/hinano|one|two|three/)
    expect(text).toContain('<script>\n</script>')
  })
})

describe('listFiles', () => {
  afterEach(() => {
    document.head.innerHTML = document.body.innerHTML = ''
  })

  it('lists resources by kind with their text', async () => {
    document.body.innerHTML = '<script type="x">inline code</script><style>.a{}</style>'
    const files = await listFiles(
      context([
        { id: 'document', url: location.href, type: 'Document' },
        {
          id: 'url:https://cdn.test/js/app.js?v=1',
          url: 'https://cdn.test/js/app.js?v=1',
          type: 'Script',
        },
        { id: 'url:https://cdn.test/logo.png', url: 'https://cdn.test/logo.png', type: 'Image' },
        { id: 'inline-script:0', url: location.href, type: 'Script', inline: true },
        { id: 'inline-style:0', url: location.href, type: 'Stylesheet', inline: true },
      ]),
      reader,
    )
    expect(files.map(({ kind, name, path }) => [kind, name, path]).slice(1)).toEqual([
      ['script', 'app.js?v=1', 'cdn.test/js/'],
      ['script', '<script> #1', 'Inline'],
      ['style', '<style> #1', 'Inline'],
    ])
    expect(await Promise.all(files.slice(1).map((file) => file.read()))).toEqual([
      'text of https://cdn.test/js/app.js?v=1',
      'inline code',
      '.a{}',
    ])
  })

  it('reads the document itself when the Sources domain is missing', async () => {
    document.body.innerHTML = '<style>.b{}</style>'
    const files = await listFiles(context(undefined), reader)
    expect(files.map((file) => file.kind)).toEqual(['html', 'style'])
  })

  it('lists only recorded text responses', async () => {
    const request = (id: string, extra: object = {}) => ({
      id,
      type: 'Fetch',
      method: 'GET',
      url: `https://api.test/v1/${id}`,
      mimeType: 'application/json',
      finished: true,
      initiator: { type: 'script' },
      ...extra,
    })
    const files = await listFiles(
      context(
        [
          {
            id: 'url:https://api.test/v1/app.js',
            url: 'https://api.test/v1/app.js',
            type: 'Script',
          },
        ],
        [
          request('app.js', { mimeType: 'text/javascript' }),
          request('ok', {
            status: 201,
            requestHeaders: { 'x-token': 'abc' },
            postData: '{}',
          }),
          request('pending', { finished: false }),
          request('failed', { failed: 'net::ERR' }),
          request('image', { mimeType: 'image/png' }),
          request('timing', { initiator: { type: 'parser' } }),
          request('css', { type: 'Stylesheet' }),
          request('gone'),
        ],
      ),
      reader,
    )
    const responses = files.filter((file) => file.kind === 'response')
    expect(responses.map((file) => file.name)).toEqual(['ok', 'gone'])
    expect(responses[0]!.path).toBe('GET api.test/v1/')
    expect(await responses[0]!.read()).toBe('body ok')
    await expect(responses[1]!.read()).rejects.toThrow('not kept')
    expect(responses[0]!.isListed!()).toBe(true)
    const requests = files.filter((file) => file.kind === 'request')
    expect(requests).toHaveLength(8)
    expect(requests.map((file) => file.requestId)).toContain('pending')
    expect((await requests[1]!.read()).split('\n')).toEqual([
      'GET https://api.test/v1/ok',
      'Status: 201',
      'Request Headers',
      'x-token: abc',
      'Request Payload',
      '{}',
    ])
  })

  it("recognizes hinano's own files", () => {
    const doc = parse('<script src="https://cdn.test/x/hinano.js"></script>')
    const isOwn = ownFiles(doc)
    expect(isOwn('https://cdn.test/x/hinano-ui.js')).toBe(true)
    expect(isOwn('https://cdn.test/x/plugins/react.js')).toBe(true)
    expect(isOwn('https://cdn.test/x/app.js')).toBe(false)
    expect(isOwn('https://cdn.test/plugins/react.js')).toBe(false)
  })
})

describe('createReader', () => {
  afterEach(() => vi.restoreAllMocks())

  const setUp = (fetcher: (url: string, init: RequestInit) => Promise<unknown>) => {
    const create = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((name: string) => {
      const element = create(name)
      if (name === 'iframe') {
        Object.defineProperty(element, 'contentWindow', { value: { fetch: fetcher } })
        setTimeout(() => element.dispatchEvent(new Event('load')))
      }
      return element
    }) as typeof document.createElement)
    const container = create('div')
    return { container, reader: createReader(container) }
  }

  it('reads through a frame, caches, and removes the frame', async () => {
    const fetcher = vi.fn<() => Promise<unknown>>(async () => ({
      ok: true,
      text: async () => 'text',
    }))
    const { container, reader: own } = setUp(fetcher)
    expect(await own.read('https://a.test/x.js')).toBe('text')
    await own.read('https://a.test/x.js')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(container.querySelector('iframe')).toBeTruthy()
    own.stop()
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('remembers failures until asked to retry', async () => {
    const fetcher = vi.fn<() => Promise<unknown>>(async () => ({ ok: false, status: 404 }))
    const { reader: own } = setUp(fetcher)
    await expect(own.read('https://a.test/x.js')).rejects.toThrow('HTTP 404')
    await expect(own.read('https://a.test/x.js')).rejects.toThrow('HTTP 404')
    expect(fetcher).toHaveBeenCalledTimes(1)
    own.retry()
    await expect(own.read('https://a.test/x.js')).rejects.toThrow(/./)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('reads again after being stopped halfway', async () => {
    let calls = 0
    const { reader: own } = setUp((_, { signal }) =>
      ++calls === 1
        ? new Promise((_resolve, reject) => signal!.addEventListener('abort', reject))
        : Promise.resolve({ ok: true, text: async () => 'second' }),
    )
    const first = own.read('https://a.test/x.js')
    await vi.waitFor(() => expect(calls).toBe(1))
    own.stop()
    const second = own.read('https://a.test/x.js')
    await expect(first).rejects.toThrow(/./)
    expect(await second).toBe('second')
  })
})
