import { describe, expect, it } from 'vitest'
import {
  createByteMeter,
  createFpsMeter,
  describeError,
  extentOf,
  formatClock,
  formatRanges,
  isSeekable,
  nameOf,
  sectionsOf,
  stateOf,
  toRanges,
} from '../src/model'
import type { MediaRange } from '../src/model'

const ranges = (...list: MediaRange[]) =>
  ({
    length: list.length,
    start: (index: number) => list[index]![0],
    end: (index: number) => list[index]![1],
  }) as TimeRanges

const BASE = {
  error: null,
  ended: false,
  seeking: false,
  paused: true,
  readyState: 4,
  networkState: 1,
  duration: 10,
  currentTime: 2,
  currentSrc: 'https://example.com/a/song%20one.mp3?x=1',
  srcObject: null,
  buffered: ranges([0, 5]),
  seekable: ranges([0, 10]),
  played: ranges(),
  playbackRate: 1,
  defaultPlaybackRate: 1,
  volume: 0.5,
  muted: false,
  textTracks: [],
  mediaKeys: null,
}

function player(tag: 'audio' | 'video', values: object = {}) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries({ ...BASE, ...values })) {
    Object.defineProperty(el, key, { configurable: true, writable: true, value })
  }
  return el
}

const rowsOf = (el: HTMLMediaElement) =>
  Object.fromEntries(sectionsOf(el).flatMap(({ rows }) => rows))

describe('formatting', () => {
  it('formats clocks', () => {
    expect(formatClock(0)).toBe('0:00.0')
    expect(formatClock(59.96)).toBe('1:00.0')
    expect(formatClock(3725.25)).toBe('1:02:05.3')
    expect(formatClock(Infinity)).toBe('Live')
    expect(formatClock(NaN)).toBe('–')
  })

  it('reads and formats ranges', () => {
    expect(toRanges(undefined)).toEqual([])
    expect(formatRanges(toRanges(ranges([0, 1], [2, 3.5])))).toBe('0:00.0–0:01.0, 0:02.0–0:03.5')
    expect(formatRanges([])).toBe('None')
  })

  it('names errors', () => {
    expect(describeError({ code: 3, message: 'bad data' } as MediaError)).toBe(
      'MEDIA_ERR_DECODE (3): bad data',
    )
    expect(describeError({ code: 4, message: '' } as MediaError)).toBe(
      'MEDIA_ERR_SRC_NOT_SUPPORTED (4)',
    )
  })
})

describe('player state', () => {
  it('describes what it is doing', () => {
    expect(stateOf(player('audio'))).toBe('Paused')
    expect(stateOf(player('audio', { paused: false }))).toBe('Playing')
    expect(stateOf(player('audio', { paused: false, readyState: 2 }))).toBe('Buffering')
    expect(stateOf(player('audio', { seeking: true }))).toBe('Seeking')
    expect(stateOf(player('audio', { ended: true }))).toBe('Ended')
    expect(stateOf(player('audio', { networkState: 3 }))).toBe('Error')
    expect(stateOf(player('audio', { error: { code: 1 } }))).toBe('Error')
  })

  it('names players by file, kind of source or selector', () => {
    expect(nameOf(player('audio'))).toBe('song one.mp3')
    expect(nameOf(player('audio', { currentSrc: 'blob:http://x/1' }))).toBe('Blob URL')
    expect(nameOf(player('audio', { currentSrc: 'data:audio/wav;base64,AA' }))).toBe(
      'data:audio/wav',
    )
    expect(nameOf(player('audio', { currentSrc: 'https://x/%E0%A4%A' }))).toBe('%E0%A4%A')
    expect(nameOf(player('video', { srcObject: { getTracks: () => [] } }))).toBe('MediaStream')
    const el = player('video', { currentSrc: '' })
    el.className = 'hero wide big'
    expect(nameOf(el)).toBe('video.hero.wide')
  })

  it('uses the furthest position as the extent of a live stream', () => {
    expect(extentOf(player('audio'))).toBe(10)
    expect(extentOf(player('audio', { duration: Infinity, seekable: ranges([0, 30]) }))).toBe(30)
    expect(extentOf(player('audio', { duration: NaN, seekable: ranges([0, Infinity]) }))).toBe(5)
  })

  it('cannot seek streams or players without data', () => {
    expect(isSeekable(player('audio'))).toBe(true)
    expect(isSeekable(player('audio', { seekable: ranges() }))).toBe(false)
    expect(isSeekable(player('audio', { seekable: ranges([0, 0]) }))).toBe(false)
    expect(isSeekable(player('audio', { srcObject: {} }))).toBe(false)
  })
})

describe('sectionsOf', () => {
  it('lists the properties of an audio player', () => {
    const el = player('audio', { muted: true, defaultPlaybackRate: 2, mediaKeys: {} })
    expect(sectionsOf(el).map(({ title }) => title)).toEqual(['Player'])
    expect(rowsOf(el)).toMatchObject({
      readyState: '4 (HAVE_ENOUGH_DATA)',
      networkState: '1 (NETWORK_IDLE)',
      'Source type': 'URL',
      'Playback rate': '1× (default 2×)',
      Volume: '50% (muted)',
      'Encryption keys': 'Set (EME)',
      Element: 'audio (not in the page)',
    })
    expect(rowsOf(el)).not.toHaveProperty('Error')
  })

  it('adds frames and resolution for video', () => {
    const el = player('video', {
      videoWidth: 640,
      videoHeight: 360,
      getVideoPlaybackQuality: () => ({ totalVideoFrames: 200, droppedVideoFrames: 5 }),
    })
    expect(rowsOf(el)).toMatchObject({
      Resolution: '640×360',
      Frames: '200',
      'Dropped frames': '5 (2.5%)',
      'Frame rate': '–',
    })
  })

  it('lists stream tracks with their settings', () => {
    const track = {
      kind: 'video',
      label: 'cam',
      readyState: 'live',
      enabled: true,
      muted: false,
      getSettings: () => ({ width: 320, frameRate: 29.97 }),
    }
    const el = player('video', { srcObject: { id: 's', active: true, getTracks: () => [track] } })
    expect(sectionsOf(el).map(({ title }) => title)).toEqual([
      'Player',
      'Video',
      'Stream',
      'Video stream track',
    ])
    expect(rowsOf(el)).toMatchObject({ Label: 'cam', width: '320', frameRate: '29.97' })
  })

  it('describes a MediaSource', () => {
    const el = player('audio', { currentSrc: 'blob:x' })
    const mediaSource = { readyState: 'open', sourceBuffers: [{}] } as unknown as MediaSource
    const rows = Object.fromEntries(sectionsOf(el, { mediaSource })[0]!.rows)
    expect(rows['Source type']).toBe('MediaSource (open, 1 buffer)')
  })

  it('lists source buffers with their type, also once removed', () => {
    const removed = {
      get buffered(): TimeRanges {
        throw new DOMException('removed', 'InvalidStateError')
      },
    }
    const open = { buffered: ranges([0, 4]), updating: true }
    const mediaSource = {
      readyState: 'open',
      sourceBuffers: [open, removed],
    } as unknown as MediaSource
    const bufferType = (buffer: unknown) =>
      buffer === open ? 'audio/mp4; codecs="mp4a.40.2"' : undefined
    const sections = sectionsOf(player('audio', { currentSrc: 'blob:x' }), {
      mediaSource,
      bufferType,
    })
    expect(sections.find(({ title }) => title === 'Source buffers')!.rows).toEqual([
      ['Audio buffer', 'audio/mp4; codecs="mp4a.40.2" · buffered 0:00.0–0:04.0 · updating'],
      ['Buffer', 'Type not known · buffered None'],
    ])
  })
})

describe('createFpsMeter', () => {
  it('measures shown frames over about a second', () => {
    const quality = { totalVideoFrames: 0, droppedVideoFrames: 0 }
    const el = player('video', { paused: false, getVideoPlaybackQuality: () => quality })
    const measure = createFpsMeter()
    const at = (now: number, total: number, dropped = 0) => {
      quality.totalVideoFrames = total
      quality.droppedVideoFrames = dropped
      return measure(el, now)
    }
    expect(at(0, 0)).toBeUndefined()
    expect(at(500, 15)).toBeUndefined()
    expect(at(1000, 32, 2)).toBe(30)
    expect(at(1500, 32, 2)).toBe(15)
    expect(at(2000, 0)).toBeUndefined()
  })

  it('has nothing to say about paused or audio players', () => {
    const measure = createFpsMeter()
    expect(measure(player('audio', { paused: false }), 0)).toBeUndefined()
    expect(measure(player('video'), 0)).toBeUndefined()
  })
})

describe('createByteMeter', () => {
  it('feeds the bitrate rows', () => {
    const el = player('video', { paused: false, webkitVideoDecodedByteCount: 0 })
    const measure = createByteMeter('Video')
    const at = (now: number, webkitVideoDecodedByteCount: number) =>
      measure(Object.assign(el, { webkitVideoDecodedByteCount }), now)
    expect(at(0, 0)).toBeUndefined()
    expect(at(1000, 1000)).toBeUndefined()
    expect(at(3000, 501_000)).toBe(250_000)
    const rows = sectionsOf(el, { videoBytes: 250_000 }).flatMap((section) => section.rows)
    expect(rows).toContainEqual(['Bitrate', '2,000 kbps'])
  })
})
