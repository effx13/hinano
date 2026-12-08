import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import { afterEach, describe, expect, it } from 'vitest'
import { infoDomain, navigationPhases } from '../src/agent'
import { infoGroups, infoText } from '../src/rows'

let agent: Agent | undefined

afterEach(() => {
  agent?.dispose()
  agent = undefined
})

function setup() {
  agent = createAgent({ domains: [infoDomain] })
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  return createSession(client)
}

describe('info agent', () => {
  it('reports page and device details', async () => {
    document.title = 'Info test'
    const { info } = await setup().send('Page.getInfo', {})

    expect(info.title).toBe('Info test')
    expect(info.url).toBe(location.href)
    expect(info.userAgent).toBe(navigator.userAgent)
    expect(info.viewport.width).toBe(innerWidth)
    expect(['light', 'dark']).toContain(info.colorScheme)
  })

  it('skips navigation phases that have not happened', () => {
    const phases = navigationPhases({
      redirectStart: 0,
      redirectEnd: 0,
      domainLookupStart: 5,
      domainLookupEnd: 9,
      connectStart: 9,
      connectEnd: 20,
      secureConnectionStart: 0,
      requestStart: 21,
      responseStart: 40,
      responseEnd: 60,
      domInteractive: 90,
      domContentLoadedEventStart: 90,
      domContentLoadedEventEnd: 92,
      domComplete: 0,
      loadEventStart: 0,
      loadEventEnd: 0,
    } as PerformanceNavigationTiming)

    expect(phases.map((phase) => phase.name)).toEqual([
      'DNS',
      'Connect',
      'Request',
      'Response',
      'DOM interactive',
      'DOMContentLoaded',
    ])
  })

  it('formats copyable text with the hinano version', async () => {
    const { info } = await setup().send('Page.getInfo', {})
    const text = infoText(infoGroups(info, '1.2.3'))

    expect(text).toContain('# Page')
    expect(text).toContain(`URL: ${info.url}`)
    expect(text).toContain('Version: 1.2.3')
  })
})
