import { describe, expect, it } from 'vitest'
import {
  createMemoryTransportPair,
  createSession,
  domainOf,
  isRequest,
  ProtocolError,
} from '../src'

describe('createSession', () => {
  it('resolves responses and dispatches events', async () => {
    const [client, server] = createMemoryTransportPair()
    server.listen((message) => {
      if (!isRequest(message)) return
      server.send({ id: message.id, result: { result: { type: 'number', value: 2 } } })
      server.send({ method: 'Runtime.executionContextsCleared', params: {} })
    })
    const session = createSession(client)
    const events: unknown[] = []
    session.on('Runtime.executionContextsCleared', (params) => events.push(params))
    const response = await session.send('Runtime.evaluate', { expression: '1+1' })
    expect(response.result.value).toBe(2)
    expect(events).toHaveLength(1)
  })

  it('rejects with ProtocolError', async () => {
    const [client, server] = createMemoryTransportPair()
    server.listen((message) => {
      if (isRequest(message)) server.send({ id: message.id, error: { code: -32601, message: 'x' } })
    })
    const session = createSession(client)
    await expect(session.send('Runtime.enable', {})).rejects.toBeInstanceOf(ProtocolError)
  })
})

describe('domainOf', () => {
  it('returns the text before the first dot, or the whole name', () => {
    expect(domainOf('Network.requestWillBeSent')).toBe('Network')
    expect(domainOf('Page')).toBe('Page')
  })
})
