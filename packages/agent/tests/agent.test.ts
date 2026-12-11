import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { ConsoleAPICalledEvent } from '@hinano/protocol'
import { afterEach, describe, expect, it } from 'vitest'
import { createAgent, defineDomain } from '../src'
import type { Agent } from '../src'

let agent: Agent | undefined

afterEach(() => {
  agent?.dispose()
  agent = undefined
})

function setup() {
  agent = createAgent()
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  return createSession(client)
}

describe('agent', () => {
  it('evaluates expressions in repl mode', async () => {
    const session = setup()
    const { result } = await session.send('Runtime.evaluate', {
      expression: '{ a: 1 }',
      replMode: true,
      generatePreview: true,
    })
    expect(result.type).toBe('object')
    expect(result.preview?.properties).toEqual([{ name: 'a', type: 'number', value: '1' }])
  })

  it('reports exceptions from evaluate', async () => {
    const session = setup()
    const response = await session.send('Runtime.evaluate', {
      expression: 'throw new TypeError("x")',
    })
    expect(response.exceptionDetails?.text).toBe('Uncaught')
    expect(response.result.subtype).toBe('error')
  })

  it('replays buffered console calls on enable', async () => {
    const session = setup()
    console.info('hello', { n: 1 })
    const events: ConsoleAPICalledEvent[] = []
    session.on('Runtime.consoleAPICalled', (event) => events.push(event))
    await session.send('Runtime.enable', {})
    await Promise.resolve()
    const last = events[events.length - 1]
    expect(last?.type).toBe('info')
    expect(last?.args[0]).toEqual({ type: 'string', value: 'hello' })
  })

  it('expands remote objects', async () => {
    const session = setup()
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'new Map([["k", 1]])',
    })
    expect(result.description).toBe('Map(1)')
    const { result: props } = await session.send('Runtime.getProperties', {
      objectId: result.objectId!,
      ownProperties: true,
    })
    expect(props.map((p) => p.name)).toEqual(['[[Entries]]', '[[Prototype]]'])
  })

  it.each(['document.body', 'new Map()', 'new ArrayBuffer(8)', '/x/g', 'new Error("x")'])(
    'lists the prototypes of %s',
    async (expression) => {
      const session = setup()
      const { result } = await session.send('Runtime.evaluate', { expression })
      let { objectId } = result
      let depth = 0
      while (objectId) {
        const { result: properties } = await session.send('Runtime.getProperties', { objectId })
        objectId = properties.find(({ name }) => name === '[[Prototype]]')?.value?.objectId
        depth++
      }
      expect(depth).toBeGreaterThan(2)
    },
  )

  it('previews the entries of maps and sets', async () => {
    const session = setup()
    const preview = async (expression: string) =>
      (await session.send('Runtime.evaluate', { expression, generatePreview: true })).result.preview
    expect(await preview('new Map([["k", 1], [2, {}]])')).toMatchObject({
      overflow: false,
      properties: [
        { name: 'k', type: 'number', value: '1' },
        { name: '2', type: 'object', value: 'Object' },
      ],
    })
    const set = await preview('new Set([1, 2, 3, 4, 5, 6])')
    expect(set?.overflow).toBe(true)
    expect(set?.properties.map((property) => property.value)).toEqual(['1', '2', '3', '4', '5'])
  })

  it('describes errors whose stack has no message, and their cause', async () => {
    const session = setup()
    const { result } = await session.send('Runtime.evaluate', {
      expression: `(() => {
        const error = new TypeError('boom')
        error.stack = 'f@https://x.dev/app.js:1:2'
        error.cause = new Error('why')
        error.cause.stack = undefined
        return error
      })()`,
    })
    expect(result.description).toBe(
      'TypeError: boom\nf@https://x.dev/app.js:1:2\nCaused by: Error: why',
    )
  })

  it('keeps let and const from every line in repl mode', async () => {
    const session = setup()
    await session.send('Runtime.evaluate', {
      expression: 'const replA = 1\nlet replB = 2',
      replMode: true,
    })
    const { result } = await session.send('Runtime.evaluate', { expression: 'replA + replB' })
    expect(result.value).toBe(3)
  })

  it('reports where console methods were called', async () => {
    const session = setup()
    const events: ConsoleAPICalledEvent[] = []
    session.on('Runtime.consoleAPICalled', (event) => events.push(event))
    await session.send('Runtime.enable', {})
    console.log('here')
    await Promise.resolve()
    expect(events[events.length - 1]?.stackTrace?.callFrames[0]?.url).toContain('agent.test.ts')
  })

  it('serializes special numbers', async () => {
    const session = setup()
    const { result } = await session.send('Runtime.evaluate', { expression: '-0' })
    expect(result.unserializableValue).toBe('-0')
  })
})

describe('runtime extras', () => {
  it('awaits promises and returns by value', async () => {
    const session = setup()
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'Promise.resolve({ a: [1, 2] })',
      awaitPromise: true,
      returnByValue: true,
    })
    expect(result.value).toEqual({ a: [1, 2] })
  })

  it('calls functions on remote objects', async () => {
    const session = setup()
    const { result: target } = await session.send('Runtime.evaluate', { expression: '({ n: 2 })' })
    const { result } = await session.send('Runtime.callFunctionOn', {
      functionDeclaration: 'function (m) { return this.n * m }',
      objectId: target.objectId!,
      arguments: [{ value: 21 }],
      returnByValue: true,
    })
    expect(result.value).toBe(42)
  })

  it('rejects unknown methods', async () => {
    const session = setup()
    await expect(session.send('Page.getInfo', {})).rejects.toThrow("'Page.getInfo' wasn't found")
  })
})

describe('domains', () => {
  it('registers late domains with use()', async () => {
    agent = createAgent()
    const [client, server] = createMemoryTransportPair()
    agent.connect(server)
    const session = createSession(client)
    const factory = defineDomain(() => ({
      names: ['Page'],
      handlers: { 'Page.reload': () => ({}) },
    }))
    const release = agent.use(factory)
    expect(agent.use(factory)).toBe(release)
    await expect(session.send('Page.reload', {})).resolves.toEqual({})
    release()
    await expect(session.send('Page.reload', {})).rejects.toThrow("'Page.reload' wasn't found")
  })
})

describe('domain lifecycle', () => {
  it('deduplicates domains by key across factory copies', () => {
    let installs = 0
    const make = () =>
      defineDomain(() => {
        installs += 1
        return { names: ['Keyed'], handlers: {} }
      }, 'keyed')
    const agent = createAgent({ domains: [] })
    const release = agent.use(make())
    expect(agent.use(make())).toBe(release)
    expect(installs).toBe(1)
    agent.dispose()
  })

  it('disables domains a connection enabled when it disconnects', async () => {
    const disabled: string[] = []
    const domain = defineDomain(() => ({
      names: ['Tracked'],
      handlers: {},
      onDisable: (name) => disabled.push(name),
    }))
    const agent = createAgent({ domains: [domain] })
    const [client, server] = createMemoryTransportPair()
    const disconnect = agent.connect(server)
    const session = createSession(client)
    await session.send('Tracked.enable' as never, {} as never)

    disconnect()
    disconnect()
    expect(disabled).toEqual(['Tracked'])
    agent.dispose()
  })
})
