import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { describe, expect, it } from 'vitest'
import { createAgent, createObjectAccess, defaultDomains } from '../src'

describe('createObjectAccess', () => {
  it('registers page values in the agent store without touching globals', async () => {
    const objects = createObjectAccess()
    const agent = createAgent({ domains: [...defaultDomains, objects.domain] })
    const [client, server] = createMemoryTransportPair()
    agent.connect(server)
    const session = createSession(client)
    const before = Object.getOwnPropertyNames(globalThis)

    const element = document.createElement('p')
    const objectId = objects.register(element, 'test')!
    expect(agent.store.get(objectId)).toBe(element)
    expect(objects.resolve(objectId)).toBe(element)
    expect(Object.getOwnPropertyNames(globalThis)).toEqual(before)

    const { result } = await session.send('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: 'function () { return this.localName }',
      returnByValue: true,
    })
    expect(result.value).toBe('p')

    const evaluated = await session.send('Runtime.evaluate', { expression: '({ a: 1 })' })
    expect(objects.resolve(evaluated.result.objectId!)).toEqual({ a: 1 })

    const other = objects.register({}, 'test')!
    objects.release(other)
    expect(objects.resolve(other)).toBeUndefined()
    expect(objects.resolve(objectId)).toBe(element)

    objects.releaseGroup('test')
    expect(objects.resolve(objectId)).toBeUndefined()
    agent.dispose()
  })

  it('does nothing before the domain is installed and after it is released', () => {
    const objects = createObjectAccess()
    expect(objects.register({}, 'test')).toBeUndefined()
    expect(objects.resolve('1')).toBeUndefined()
    objects.releaseGroup('test')

    const agent = createAgent({ domains: [] })
    const release = agent.use(objects.domain)
    expect(objects.register({}, 'test')).toBe('1')
    release()
    expect(objects.register({}, 'test')).toBeUndefined()
    agent.dispose()
  })
})
