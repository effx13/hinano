/** One label and value in a {@link MediaSection}. */
export type MediaRow = [label: string, value: string]

/** A titled group of properties of a player. */
export interface MediaSection {
  title: string
  rows: MediaRow[]
}

/** A start and end position in seconds. */
export type MediaRange = [start: number, end: number]

/** What a player is doing, in one word. */
export type MediaState = 'Error' | 'Ended' | 'Seeking' | 'Paused' | 'Buffering' | 'Playing'

const READY_STATES = [
  'HAVE_NOTHING',
  'HAVE_METADATA',
  'HAVE_CURRENT_DATA',
  'HAVE_FUTURE_DATA',
  'HAVE_ENOUGH_DATA',
]

const NETWORK_STATES = ['NETWORK_EMPTY', 'NETWORK_IDLE', 'NETWORK_LOADING', 'NETWORK_NO_SOURCE']

const ERRORS = [
  '',
  'MEDIA_ERR_ABORTED',
  'MEDIA_ERR_NETWORK',
  'MEDIA_ERR_DECODE',
  'MEDIA_ERR_SRC_NOT_SUPPORTED',
]

const MAX_URL = 300

const short = (text: string) => (text.length > MAX_URL ? `${text.slice(0, MAX_URL)}…` : text)

const named = (names: readonly string[], value: number) =>
  names[value] ? `${value} (${names[value]})` : String(value)

const yesNo = (value: boolean) => (value ? 'Yes' : 'No')

const round = (value: number, digits = 2) => String(Number(value.toFixed(digits)))

const isVideo = (el: HTMLMediaElement): el is HTMLVideoElement => el.localName === 'video'

/**
 * Formats a media position or duration.
 *
 * @param seconds - Seconds, as from `currentTime` or `duration`.
 * @returns `1:02.5` style text, `Live` for infinity, and `–` while unknown.
 */
export function formatClock(seconds: number): string {
  if (seconds === Infinity) return 'Live'
  if (!Number.isFinite(seconds)) return '–'
  const tenths = Math.round(Math.max(0, seconds) * 10)
  const total = Math.floor(tenths / 10)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const rest = `${String(total % 60).padStart(2, '0')}.${tenths % 10}`
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/**
 * Names a media error like `MEDIA_ERR_NETWORK (2): message`.
 *
 * @param error - The element's `error`.
 */
export function describeError(error: MediaError): string {
  const name = `${ERRORS[error.code] || 'MEDIA_ERR'} (${error.code})`
  return error.message ? `${name}: ${error.message}` : name
}

/** Copies a `TimeRanges` object into an array. */
export function toRanges(ranges: TimeRanges | undefined): MediaRange[] {
  const list: MediaRange[] = []
  for (let i = 0; i < (ranges?.length ?? 0); i++) list.push([ranges!.start(i), ranges!.end(i)])
  return list
}

/** Formats ranges as `0:00.0–0:05.2, 0:08.0–0:09.0`, or `None`. */
export function formatRanges(ranges: readonly MediaRange[]): string {
  return ranges.map(([a, b]) => `${formatClock(a)}–${formatClock(b)}`).join(', ') || 'None'
}

/**
 * The length that range bars are drawn against: the duration, or the furthest known position
 * for a live stream.
 */
export function extentOf(el: HTMLMediaElement): number {
  if (Number.isFinite(el.duration)) return el.duration
  const ends = [el.seekable, el.buffered, el.played].flatMap(toRanges).map(([, end]) => end)
  return Math.max(0, ...ends.filter(Number.isFinite), el.currentTime)
}

/** Whether setting `currentTime` can work: some range is seekable and it is not a stream. */
export function isSeekable(el: HTMLMediaElement): boolean {
  return !el.srcObject && toRanges(el.seekable).some(([start, end]) => end > start)
}

/** Describes what a player is doing. */
export function stateOf(el: HTMLMediaElement): MediaState {
  if (el.error || el.networkState === 3) return 'Error'
  if (el.ended) return 'Ended'
  if (el.seeking) return 'Seeking'
  if (el.paused) return 'Paused'
  return el.readyState < 3 ? 'Buffering' : 'Playing'
}

const selectorOf = (el: Element) =>
  el.localName +
  (el.id
    ? `#${el.id}`
    : Array.from(el.classList)
        .slice(0, 2)
        .map((name) => `.${name}`)
        .join(''))

/**
 * A short name for a player: its file name, what it plays, or else its selector.
 */
export function nameOf(el: HTMLMediaElement): string {
  if (el.srcObject) return 'getTracks' in el.srcObject ? 'MediaStream' : 'MediaSource'
  const url = el.currentSrc || el.getAttribute('src') || ''
  if (url.startsWith('blob:')) return 'Blob URL'
  if (url.startsWith('data:')) return url.split(/[,;]/, 1)[0]!
  const path = url.split(/[?#]/)[0]!
  const file = path.slice(path.lastIndexOf('/') + 1) || path
  try {
    return decodeURIComponent(file) || selectorOf(el)
  } catch {
    return file
  }
}

/** Total and dropped frames, from whichever API the browser has. */
export function framesOf(el: HTMLMediaElement): { total: number; dropped: number } | undefined {
  if (!isVideo(el)) return undefined
  if (typeof el.getVideoPlaybackQuality === 'function') {
    const { totalVideoFrames, droppedVideoFrames } = el.getVideoPlaybackQuality()
    return { total: totalVideoFrames, dropped: droppedVideoFrames }
  }
  const { webkitDecodedFrameCount: total, webkitDroppedFrameCount: dropped = 0 } =
    el as unknown as { webkitDecodedFrameCount?: number; webkitDroppedFrameCount?: number }
  return total === undefined ? undefined : { total, dropped }
}

/**
 * Measures how fast a counter of a player grows, from its change over the last moments. Call
 * the result repeatedly while the number is on screen.
 *
 * @param read - Reads the counter, or `undefined` where the browser does not have it.
 * @param span - How many milliseconds to look back.
 * @returns A function that takes the element and the time in milliseconds and returns the
 * growth per second, or `undefined` while it is paused or there is too little to go on.
 */
export function createMeter(
  read: (el: HTMLMediaElement) => number | undefined,
  span = 1000,
): (el: HTMLMediaElement, now: number) => number | undefined {
  const samples = new WeakMap<HTMLMediaElement, { now: number; value: number }[]>()
  return (el, now) => {
    const value = read(el)
    if (value === undefined || el.paused) {
      samples.delete(el)
      return undefined
    }
    let list = samples.get(el) ?? []
    const last = list[list.length - 1]
    if (last && (value < last.value || now - last.now > 3000)) list = []
    list.push({ now, value })
    while (list.length > 2 && now - list[1]!.now >= span) list.shift()
    samples.set(el, list)
    const first = list[0]!
    const elapsed = now - first.now
    return elapsed < 900 ? undefined : ((value - first.value) * 1000) / elapsed
  }
}

/** Estimates the frames shown per second. See {@link createMeter}. */
export const createFpsMeter = () =>
  createMeter((el) => {
    const frames = framesOf(el)
    return frames && frames.total - frames.dropped
  })

/** Estimates the bytes of compressed audio or video used per second. See {@link createMeter}. */
export const createByteMeter = (kind: 'Audio' | 'Video') =>
  createMeter(
    (el) => (el as unknown as Record<string, number>)[`webkit${kind}DecodedByteCount`] || undefined,
    4000,
  )

const bitrate = (bytes: number) => `${Math.round((bytes * 8) / 1000).toLocaleString('en')} kbps`

function sourceKind(el: HTMLMediaElement, mediaSource: MediaSource | undefined): string {
  if (el.srcObject) return 'getTracks' in el.srcObject ? 'MediaStream' : 'MediaSource'
  if (mediaSource) {
    const count = mediaSource.sourceBuffers.length
    return `MediaSource (${mediaSource.readyState}, ${count} ${count === 1 ? 'buffer' : 'buffers'})`
  }
  const url = el.currentSrc
  if (url.startsWith('blob:')) return 'Blob URL (file or MediaSource)'
  if (url.startsWith('data:')) return 'Data URL'
  return url ? 'URL' : 'None'
}

function flagsOf(el: HTMLMediaElement): string {
  return (
    ['autoplay', 'controls', 'loop', 'muted', 'playsinline', 'disableremoteplayback']
      .filter((name) => el.hasAttribute(name))
      .join(', ') || 'None'
  )
}

function listOf<T>(list: ArrayLike<T> | undefined): T[] {
  return list ? Array.from(list) : []
}

const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')

interface MediaTrack {
  kind: string
  label: string
  language: string
  enabled?: boolean
  selected?: boolean
}

function trackRows(el: HTMLMediaElement): MediaRow[] {
  const { audioTracks, videoTracks } = el as unknown as {
    audioTracks?: ArrayLike<MediaTrack>
    videoTracks?: ArrayLike<MediaTrack>
  }
  const own = (title: string, track: MediaTrack, on: boolean | undefined): MediaRow => [
    title,
    joined(track.label, track.language, track.kind, on ? 'on' : 'off'),
  ]
  return [
    ...listOf(videoTracks).map((track) => own('Video track', track, track.selected)),
    ...listOf(audioTracks).map((track) => own('Audio track', track, track.enabled)),
    ...listOf(el.textTracks).map((track): MediaRow => [
      'Text track',
      joined(
        track.label,
        track.language,
        track.kind,
        track.mode,
        !!track.cues && `${track.cues.length} cues`,
      ),
    ]),
  ]
}

function streamSections(stream: MediaStream): MediaSection[] {
  return [
    {
      title: 'Stream',
      rows: [
        ['Id', stream.id],
        ['Active', yesNo(stream.active)],
      ],
    },
    ...stream.getTracks().map((track) => ({
      title: `${track.kind === 'video' ? 'Video' : 'Audio'} stream track`,
      rows: [
        ['Label', track.label || '–'],
        ['State', track.readyState],
        ['Enabled', yesNo(track.enabled)],
        ['Muted', yesNo(track.muted)],
        ...Object.entries(track.getSettings?.() ?? {}).map(([key, value]): MediaRow => [
          key,
          typeof value === 'number' ? round(value) : String(value),
        ]),
      ] as MediaRow[],
    })),
  ]
}

function bufferRows(
  source: MediaSource,
  typeOf: (buffer: SourceBuffer) => string | undefined = () => undefined,
): MediaRow[] {
  return listOf(source.sourceBuffers).map((buffer): MediaRow => {
    const type = typeOf(buffer)
    const kind = /^(audio|video)\//.exec(type ?? '')?.[1]
    let ranges: MediaRange[] = []
    try {
      ranges = toRanges(buffer.buffered)
    } catch {}
    return [
      kind ? `${kind[0]!.toUpperCase()}${kind.slice(1)} buffer` : 'Buffer',
      joined(
        type ?? 'Type not known',
        `buffered ${formatRanges(ranges)}`,
        buffer.updating && 'updating',
      ),
    ]
  })
}

/** What {@link sectionsOf} cannot read from the player itself. */
export interface MediaExtra {
  /** From {@link createFpsMeter}. */
  fps?: number
  /** From {@link createByteMeter}. */
  audioBytes?: number
  /** From {@link createByteMeter}. */
  videoBytes?: number
  /** The MediaSource behind the player's blob URL. */
  mediaSource?: MediaSource
  /** Finds the MIME type a source buffer was made with. */
  bufferType?: (buffer: SourceBuffer) => string | undefined
}

/**
 * Reads everything the Properties tab shows about a player, as text.
 *
 * @param el - The player.
 * @param extra - See {@link MediaExtra}.
 * @returns The sections that apply. Sections that do not, such as Video for an audio element,
 * are left out.
 */
export function sectionsOf(el: HTMLMediaElement, extra: MediaExtra = {}): MediaSection[] {
  const { fps, audioBytes, videoBytes, mediaSource, bufferType } = extra
  const sections: MediaSection[] = []
  const general: MediaRow[] = []
  if (el.error) general.push(['Error', describeError(el.error)])
  else if (el.networkState === 3) general.push(['Error', 'No source could be loaded'])
  general.push(
    ['State', stateOf(el)],
    ['currentSrc', short(el.currentSrc) || '–'],
    ['src', short(el.getAttribute('src') ?? '') || '–'],
    ['Source type', sourceKind(el, mediaSource)],
  )
  for (const source of Array.from(el.querySelectorAll('source'))) {
    const type =
      source.type && ` (${source.type}, can play: ${el.canPlayType(source.type) || 'no'})`
    general.push(['<source>', short(source.getAttribute('src') ?? '') + type])
  }
  general.push(
    ['Duration', formatClock(el.duration)],
    ['Current time', formatClock(el.currentTime)],
    ['readyState', named(READY_STATES, el.readyState)],
    ['networkState', named(NETWORK_STATES, el.networkState)],
    [
      'Playback rate',
      `${round(el.playbackRate)}×` +
        (el.defaultPlaybackRate === 1 ? '' : ` (default ${round(el.defaultPlaybackRate)}×)`),
    ],
    ['Volume', `${Math.round(el.volume * 100)}%${el.muted ? ' (muted)' : ''}`],
    ...(audioBytes ? ([['Audio bitrate', bitrate(audioBytes)]] as MediaRow[]) : []),
    ['preload', el.preload || '–'],
    ['crossOrigin', el.crossOrigin ?? 'Not set'],
    ['Attributes', flagsOf(el)],
    ['Encryption keys', el.mediaKeys ? 'Set (EME)' : 'None'],
    ['Element', selectorOf(el) + (el.isConnected ? '' : ' (not in the page)')],
  )
  sections.push({ title: 'Player', rows: general })

  if (isVideo(el)) {
    const box = el.getBoundingClientRect()
    const frames = framesOf(el)
    const rows: MediaRow[] = [
      ['Resolution', el.videoWidth ? `${el.videoWidth}×${el.videoHeight}` : '–'],
      ['Displayed at', `${Math.round(box.width)}×${Math.round(box.height)}`],
    ]
    if (frames) {
      const share = frames.total ? ` (${round((frames.dropped / frames.total) * 100, 1)}%)` : ''
      rows.push(
        ['Frames', String(frames.total)],
        ['Dropped frames', `${frames.dropped}${share}`],
        ['Frame rate', fps === undefined ? '–' : `${round(fps, 1)} fps`],
      )
    }
    if (videoBytes) rows.push(['Bitrate', bitrate(videoBytes)])
    if (el.poster) rows.push(['poster', short(el.poster)])
    if (document.pictureInPictureElement === el) rows.push(['Picture-in-picture', 'Yes'])
    sections.push({ title: 'Video', rows })
  }

  const stream = el.srcObject && 'sourceBuffers' in el.srcObject ? el.srcObject : mediaSource
  const buffers = stream ? bufferRows(stream, bufferType) : []
  if (buffers.length) sections.push({ title: 'Source buffers', rows: buffers })

  const tracks = trackRows(el)
  if (tracks.length) sections.push({ title: 'Tracks', rows: tracks })
  if (el.srcObject && 'getTracks' in el.srcObject) sections.push(...streamSections(el.srcObject))
  return sections
}

/**
 * Reads the page's media session, which the lock screen and media keys use.
 *
 * @returns Its metadata and state, or an empty array when the page has not set any.
 */
export function mediaSessionRows(): MediaRow[] {
  const session = (navigator as { mediaSession?: MediaSession }).mediaSession
  const metadata = session?.metadata
  if (!session || (!metadata && session.playbackState === 'none')) return []
  const rows: MediaRow[] = [['Playback state', session.playbackState]]
  if (metadata) {
    rows.push(
      ['Title', metadata.title || '–'],
      ['Artist', metadata.artist || '–'],
      ['Album', metadata.album || '–'],
      ...metadata.artwork.map(({ src, sizes }): MediaRow => [
        'Artwork',
        short(src) + (sizes ? ` (${sizes})` : ''),
      ]),
    )
  }
  return rows
}
