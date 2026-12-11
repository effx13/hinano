import { afterEach, describe, expect, it, vi } from 'vitest'
import { navigationPhases } from '../src/agent'
import { extraRows } from '../src/extra'
import { infoGroups } from '../src/rows'

const nav = navigator as Navigator & { userAgentData?: unknown }

function userAgentData(values: object | undefined) {
  Object.defineProperty(nav, 'userAgentData', {
    configurable: true,
    value: {
      getHighEntropyValues: async () => {
        if (!values) throw new Error('NotAllowedError')
        return values
      },
    },
  })
}

afterEach(() => {
  delete nav.userAgentData
  vi.restoreAllMocks()
  document.head.replaceChildren()
})

const read = async () => {
  const container = document.createElement('div')
  const groups = await extraRows(window, container)
  expect(container.childElementCount).toBe(0)
  return groups
}

describe('extraRows', () => {
  it('reads the full browser version, system and device model', async () => {
    userAgentData({
      fullVersionList: [
        { brand: 'Not?A_Brand', version: '24.0.0.0' },
        { brand: 'Chromium', version: '140.0.1.2' },
        { brand: 'Google Chrome', version: '140.0.1.2' },
      ],
      platform: 'Android',
      platformVersion: '16.0.0',
      model: 'Pixel 9',
    })
    expect((await read()).Browser).toEqual([
      ['Browser version', 'Google Chrome 140.0.1.2'],
      ['Operating system', 'Android 16.0.0'],
      ['Device model', 'Pixel 9'],
    ])
  })

  it('names Windows as people know it and leaves out what is unknown', async () => {
    const platform = 'Windows'
    userAgentData({ fullVersionList: [], platform, platformVersion: '15.0.0', model: '' })
    expect((await read()).Browser).toEqual([['Operating system', 'Windows 11']])
    userAgentData({ platform, platformVersion: '10.0.0' })
    expect((await read()).Browser).toEqual([['Operating system', 'Windows 10']])
    userAgentData(undefined)
    expect((await read()).Browser).toEqual([])
  })

  it('reads the response and the viewport meta tag, into the groups of the panel', async () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width">'
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { responseStatus: 200, nextHopProtocol: 'h3' },
    ] as unknown as PerformanceEntryList)
    const extra = await read()
    expect(extra.Page).toContainEqual(['HTTP status', '200'])
    expect(extra.Page).toContainEqual(['Viewport meta tag', 'width=device-width'])
    expect(extra.Performance).toEqual([['Protocol', 'h3']])

    const info = {
      url: 'https://a.test/',
      languages: [],
      viewport: {},
      screen: {},
    } as unknown as Parameters<typeof infoGroups>[0]
    const page = infoGroups(info, '1', extra)[0]!
    expect(page.rows[0]).toEqual(['URL', 'https://a.test/'])
    expect(page.rows).toContainEqual(['HTTP status', '200'])
  })
})

describe('navigationPhases', () => {
  it('leaves out the DNS lookup and connection of a reused connection', () => {
    const phases = navigationPhases({
      domainLookupStart: 5,
      domainLookupEnd: 5,
      connectStart: 5,
      connectEnd: 5,
      secureConnectionStart: 5,
      requestStart: 6,
      responseStart: 9,
      responseEnd: 10,
      domContentLoadedEventStart: 12,
      domContentLoadedEventEnd: 12,
    } as PerformanceNavigationTiming)
    expect(phases.map((phase) => phase.name)).toEqual(['Request', 'Response', 'DOMContentLoaded'])
  })
})
