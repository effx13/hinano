import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMediaRecorder } from '../src/recorder'
import type { MediaRecorderHandle } from '../src/recorder'

const proto = HTMLMediaElement.prototype
const originalPlay = proto.play
const originalUrl = URL.createObjectURL
let recorder: MediaRecorderHandle | undefined
const play = vi.fn<() => Promise<void> | undefined>()

beforeEach(() => {
  play.mockReset().mockResolvedValue(undefined)
  proto.play = play as typeof proto.play
})

afterEach(() => {
  recorder?.dispose()
  recorder = undefined
  proto.play = originalPlay
  URL.createObjectURL = originalUrl
  vi.useRealTimers()
  document.body.replaceChildren()
})

function add(tag: 'audio' | 'video' = 'audio', parent: ParentNode = document.body) {
  const el = document.createElement(tag)
  parent.append(el)
  return el
}

const fire = (el: Element, type: string) => el.dispatchEvent(new Event(type))
const only = () => {
  const list = recorder!.list()
  expect(list).toHaveLength(1)
  return list[0]!
}
const types = () => only().events.map(({ type }) => type)
const texts = () => only().messages.map(({ text }) => text)

describe('finding players', () => {
  it('finds players in the page and in nested open shadow roots', () => {
    add()
    const host = document.body.appendChild(document.createElement('div'))
    const inner = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'))
    add('video', inner.attachShadow({ mode: 'open' }))
    recorder = createMediaRecorder()
    recorder.scan()
    expect(recorder.list().map(({ kind }) => kind)).toEqual(['audio', 'video'])
  })

  it('finds players added later from their own events, logging the first one', () => {
    recorder = createMediaRecorder()
    fire(add(), 'loadstart')
    expect(types()).toEqual(['loadstart'])
  })

  it('finds detached players when they play', async () => {
    recorder = createMediaRecorder()
    await document.createElement('audio').play()
    expect(only().element()?.isConnected).toBe(false)
  })

  it('leaves out ignored players', () => {
    add()
    recorder = createMediaRecorder(() => true)
    expect(recorder.list()).toHaveLength(0)
  })

  it('drops old detached players past the cap', () => {
    const kept = add()
    recorder = createMediaRecorder()
    const detached = Array.from({ length: 120 }, () => document.createElement('audio'))
    detached.forEach((el) => recorder!.track(el))
    const list = recorder.list()
    expect(list).toHaveLength(100)
    expect(list[0]!.element()).toBe(kept)
    expect(list[99]!.element()).toBe(detached[119])
  })
})

describe('events', () => {
  it('shares one entry between repeats of frequent events', () => {
    const el = add()
    recorder = createMediaRecorder()
    for (const type of ['timeupdate', 'progress', 'timeupdate', 'pause', 'timeupdate'])
      fire(el, type)
    expect(only().events.map(({ type, count }) => [type, count])).toEqual([
      ['timeupdate', 2],
      ['progress', 1],
      ['pause', 1],
      ['timeupdate', 1],
    ])
  })

  it('keeps the last 500', () => {
    const el = add()
    recorder = createMediaRecorder()
    for (let i = 0; i < 510; i++) fire(el, 'seeked')
    expect(only().events).toHaveLength(500)
    recorder.clear(only(), 'events')
    expect(only().events).toHaveLength(0)
  })

  it('describes volume changes', () => {
    const el = add()
    recorder = createMediaRecorder()
    el.volume = 0.5
    el.muted = true
    fire(el, 'volumechange')
    expect(only().events[0]!.detail).toBe('50%, muted')
  })
})

describe('messages', () => {
  it('reports media errors and sources that fail', () => {
    const el = add('video')
    const source = el.appendChild(document.createElement('source'))
    source.setAttribute('src', 'nope.mp4')
    recorder = createMediaRecorder()
    fire(source, 'error')
    Object.defineProperty(el, 'error', { value: { code: 2, message: 'gone' } })
    fire(el, 'error')
    expect(texts()).toEqual(['Could not load <source> nope.mp4', 'MEDIA_ERR_NETWORK (2): gone'])
  })

  it('measures how long a player waits', () => {
    vi.useFakeTimers()
    const el = add()
    recorder = createMediaRecorder()
    fire(el, 'waiting')
    fire(el, 'waiting')
    expect(texts()).toEqual(['Waiting for data at 0:00.0'])
    vi.advanceTimersByTime(1500)
    fire(el, 'playing')
    expect(texts()).toEqual(['Waited for data for 1.50 s at 0:00.0'])
    fire(el, 'waiting')
    vi.advanceTimersByTime(10)
    fire(el, 'playing')
    expect(texts()).toHaveLength(1)
    fire(el, 'stalled')
    vi.advanceTimersByTime(300)
    fire(el, 'progress')
    expect(texts()[1]).toBe('Download stalled for 300 ms at 0:00.0')
  })

  it('reports autoplay that did not start', () => {
    vi.useFakeTimers()
    const el = add()
    el.autoplay = true
    recorder = createMediaRecorder()
    fire(el, 'canplaythrough')
    vi.advanceTimersByTime(1100)
    expect(texts()[0]).toMatch(/autoplay attribute did not start/)
  })

  it('does not report autoplay that started', () => {
    vi.useFakeTimers()
    const el = add()
    el.autoplay = true
    recorder = createMediaRecorder()
    fire(el, 'canplaythrough')
    fire(el, 'play')
    vi.advanceTimersByTime(1100)
    expect(texts()).toEqual([])
  })
})

describe('play()', () => {
  it('passes the rejection on and reports it', async () => {
    const reason = new DOMException('needs a tap', 'NotAllowedError')
    play.mockImplementation(() => Promise.reject(reason))
    const el = add()
    recorder = createMediaRecorder()
    await expect(el.play()).rejects.toBe(reason)
    expect(play.mock.contexts[0]).toBe(el)
    expect(only().messages).toMatchObject([
      { level: 'error', text: 'play() was blocked: needs a tap' },
    ])
  })

  it('looks like the original and passes odd results through', () => {
    play.mockImplementation(() => undefined)
    const el = add()
    recorder = createMediaRecorder()
    expect(proto.play).not.toBe(play)
    expect(proto.play.name).toBe(play.name)
    expect(el.play()).toBeUndefined()
  })

  it('stops everything on dispose', async () => {
    const el = add()
    const before = URL.createObjectURL
    recorder = createMediaRecorder()
    const wrapped = proto.play
    const record = only()
    recorder.dispose()
    expect(proto.play).toBe(play)
    expect(URL.createObjectURL).toBe(before)
    fire(el, 'pause')
    await wrapped.call(el)
    expect(record.events).toHaveLength(0)
    expect(recorder.list()).toHaveLength(0)
  })
})

describe('MediaSource URLs', () => {
  it('remembers which blob URLs are MediaSources', () => {
    URL.createObjectURL = () => 'blob:made'
    recorder = createMediaRecorder()
    const source = { sourceBuffers: [] } as unknown as MediaSource
    expect(URL.createObjectURL(source)).toBe('blob:made')
    expect(recorder.mediaSource('blob:made')).toBe(source)
    expect(recorder.mediaSource('blob:other')).toBeUndefined()
  })

  it('remembers the types of source buffers', () => {
    class FakeBuffer {
      changeType() {}
    }
    class FakeSource {
      addSourceBuffer() {
        return new FakeBuffer()
      }
    }
    const { addSourceBuffer } = FakeSource.prototype
    vi.stubGlobal('MediaSource', FakeSource)
    vi.stubGlobal('ManagedMediaSource', class extends FakeSource {})
    vi.stubGlobal('SourceBuffer', FakeBuffer)
    recorder = createMediaRecorder()
    const source = new MediaSource()
    const buffer = source.addSourceBuffer('video/mp4; codecs="avc1.64001f"')
    expect(recorder.bufferType(buffer)).toBe('video/mp4; codecs="avc1.64001f"')
    buffer.changeType('video/webm')
    expect(recorder.bufferType(buffer)).toBe('video/webm')
    recorder.dispose()
    expect(FakeSource.prototype.addSourceBuffer).toBe(addSourceBuffer)
    expect(Object.keys(Reflect.get(globalThis, 'ManagedMediaSource').prototype)).toEqual([])
    vi.unstubAllGlobals()
  })
})
