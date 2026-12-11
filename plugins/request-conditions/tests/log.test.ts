// @vitest-environment node
import { createAgent } from '@hinano/agent'
import { describe, expect, it } from 'vitest'
import { createRequestLog, requestLogDomain } from '../src/log'
import { cleanRule } from '../src/settings'

type Message = { method?: string; params?: Record<string, unknown> }

function connect() {
  const agent = createAgent({ domains: [() => ({ names: ['Network'], handlers: {} })] })
  const release = agent.use(requestLogDomain)
  const messages: Message[] = []
  let receive: (message: never) => void = () => undefined
  agent.connect({
    send: (message: unknown) => messages.push(message as Message),
    listen(listener: (message: never) => void) {
      receive = listener
      return () => undefined
    },
  } as never)
  receive({ id: 1, method: 'Network.enable', params: {} } as never)
  messages.length = 0
  return { messages, release }
}

const request = { url: 'https://app.test/api', method: 'POST', size: 0 }
const plan = { rule: cleanRule({ pattern: '/api' }), hold: 0 }

describe('requestLogDomain', () => {
  it('lists mocked and blocked requests in the Network panel', () => {
    const { messages, release } = connect()
    const log = createRequestLog()
    log.begin('Fetch', request, plan).reply({ status: 201, contentType: 'text/css; a', body: 'é' })
    log.begin('XHR', request, plan).fail('net::ERR_BLOCKED_BY_CLIENT')
    release()
    log.begin('XHR', request, plan).fail('late')

    expect(messages.map((item) => item.method)).toEqual([
      'Network.requestWillBeSent',
      'Network.responseReceived',
      'Network.loadingFinished',
      'Network.requestWillBeSent',
      'Network.loadingFailed',
    ])
    expect(messages[0]!.params).toMatchObject({ type: 'Fetch', request: { method: 'POST' } })
    expect(messages[1]!.params!.response).toMatchObject({ status: 201, mimeType: 'text/css' })
    expect(messages[2]!.params).toMatchObject({ decodedBodySize: 2 })
    expect(messages[4]!.params).toMatchObject({ errorText: 'net::ERR_BLOCKED_BY_CLIENT' })
    expect(messages[0]!.params!.requestId).not.toBe(messages[3]!.params!.requestId)
  })
})
