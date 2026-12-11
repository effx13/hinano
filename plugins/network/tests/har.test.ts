import { describe, expect, it, vi } from 'vitest'
import { phasesOf, toHar } from '../src/har'
import type { NetworkEntry, ResponseBody } from '../src/store'

const base: NetworkEntry = {
  id: 'n1',
  type: 'Fetch',
  url: 'https://api.example.com/users?page=2#top',
  name: 'users?page=2',
  method: 'POST',
  requestHeaders: { 'content-type': 'application/json', authorization: 'Bearer secret' },
  initiator: { type: 'other' },
  start: 1_000,
  responseTime: 1_040,
  end: 1_050,
  finished: true,
  status: 200,
  size: 120,
  decodedSize: 300,
  mimeType: 'application/json',
  responseHeaders: { 'content-type': 'application/json' },
  messages: [],
}

const getResponseBody = vi.fn<(id: string) => Promise<ResponseBody>>(async () => ({
  body: '[]',
  base64Encoded: false,
}))
const getRequestPostData = vi.fn<(id: string) => Promise<string>>(async (id) => {
  if (id !== 'n1') throw new Error('none')
  return '{"a":1}'
})

describe('HAR', () => {
  it('does not download requests made before it ran', async () => {
    getResponseBody.mockClear()
    await toHar([{ ...base, initiator: { type: 'parser' } }], {
      getResponseBody,
      getRequestPostData,
    })
    expect(getResponseBody).not.toHaveBeenCalled()
  })

  it('describes requests without the Authorization header', async () => {
    const { log } = await toHar([base], { getResponseBody, getRequestPostData })
    expect(log.version).toBe('1.2')
    expect(log.entries[0]).toMatchObject({
      startedDateTime: '1970-01-01T00:00:01.000Z',
      time: 50,
      request: {
        method: 'POST',
        url: 'https://api.example.com/users?page=2',
        headers: [{ name: 'content-type', value: 'application/json' }],
        queryString: [{ name: 'page', value: '2' }],
        postData: { mimeType: 'application/json', text: '{"a":1}' },
      },
      response: { status: 200, content: { size: 300, text: '[]' }, _transferSize: 120 },
      timings: { blocked: -1, dns: -1, connect: -1, send: 0, wait: 40, receive: 10 },
    })
  })

  it('does not download resources again, and keeps failed and cached requests', async () => {
    getResponseBody.mockClear()
    const { log } = await toHar(
      [
        { ...base, id: 'n2', type: 'Image', cached: true },
        {
          ...base,
          id: 'n3',
          type: 'Script',
          status: undefined,
          responseHeaders: undefined,
          end: undefined,
          responseTime: undefined,
          failed: 'net::ERR_FAILED',
        },
      ],
      { getResponseBody, getRequestPostData },
    )
    expect(getResponseBody).not.toHaveBeenCalled()
    expect(log.entries[0]!.response._transferSize).toBe(0)
    expect(log.entries[0]!.request.postData).toBeUndefined()
    expect(log.entries[1]).toMatchObject({
      time: 0,
      response: { status: 0, _error: 'net::ERR_FAILED' },
    })
  })

  it('prefers the phases of Resource Timing', () => {
    expect(phasesOf({ ...base, timing: { waiting: 3 } })).toEqual({ waiting: 3 })
    expect(phasesOf({ ...base, end: undefined })).toEqual({ waiting: 40, download: undefined })
  })
})
