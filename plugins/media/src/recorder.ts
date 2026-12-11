import { patchMethod } from '@hinano/plugin-kit'
import { describeError, formatClock } from './model'

/** One line of a player's event log. Entries are replaced, never changed. */
export interface MediaEventEntry {
  readonly id: number
  /** Milliseconds since the page started loading. */
  readonly time: number
  readonly type: string
  /** The player's `currentTime` in seconds. */
  readonly position: number
  readonly detail: string
  /** How many of the same event in a row this stands for. */
  readonly count: number
}

/** One line of a player's message list. Entries are replaced, never changed. */
export interface MediaMessage {
  readonly id: number
  /** Milliseconds since the page started loading. */
  readonly time: number
  readonly level: 'info' | 'warning' | 'error'
  readonly text: string
}

/** A player the recorder has seen. */
export interface MediaRecord {
  readonly id: number
  /** `audio` or `video`. */
  readonly kind: string
  readonly events: readonly MediaEventEntry[]
  readonly messages: readonly MediaMessage[]
  /** The element, or `undefined` once it has been garbage collected. */
  element(): HTMLMediaElement | undefined
}

/** Records the media players of a page. Made by {@link createMediaRecorder}. */
export interface MediaRecorderHandle {
  /** The players that still exist, in the order they were seen. */
  list(): readonly MediaRecord[]
  /**
   * Searches the document for players that are not known yet.
   *
   * @param deep - Whether to look into open shadow roots too, which visits every element.
   * Defaults to `true`.
   */
  scan(deep?: boolean): void
  /** Starts recording one player. Players already known are left alone. */
  track(element: HTMLMediaElement): void
  /** The `MediaSource` behind a blob URL, when its URL was made while recording. */
  mediaSource(url: string): MediaSource | undefined
  /** The MIME type and codecs a buffer was made with, when it was made while recording. */
  bufferType(buffer: SourceBuffer): string | undefined
  /** Forgets a player's events or messages. */
  clear(record: MediaRecord, what: 'events' | 'messages'): void
  /** Calls back after anything was recorded. */
  subscribe(listener: () => void): () => void
  /** Stops recording and restores everything that was patched. */
  dispose(): void
}

interface Reference<T> {
  deref(): T | undefined
}

type WaitKind = 'waiting' | 'stalled'

interface Wait {
  message: MediaMessage
  at: string
}

interface Entry extends MediaRecord {
  events: MediaEventEntry[]
  messages: MediaMessage[]
  started: boolean
  waits: Map<WaitKind, Wait>
}

const MAX_EVENTS = 500
const MAX_MESSAGES = 200
const MAX_PLAYERS = 100
const MIN_WAIT = 50

/** Events that fire all the time, so repeats share one log entry. */
export const FREQUENT: readonly string[] = ['timeupdate', 'progress']

const EVENTS = [
  'abort',
  'canplay',
  'canplaythrough',
  'durationchange',
  'emptied',
  'encrypted',
  'ended',
  'enterpictureinpicture',
  'error',
  'leavepictureinpicture',
  'loadeddata',
  'loadedmetadata',
  'loadstart',
  'pause',
  'play',
  'playing',
  'progress',
  'ratechange',
  'resize',
  'seeked',
  'seeking',
  'stalled',
  'suspend',
  'timeupdate',
  'volumechange',
  'waiting',
  'waitingforkey',
]

const DISCOVER = ['loadstart', 'loadedmetadata', 'play', 'playing', 'error']

const WAITS: Record<WaitKind, { ends: readonly string[]; during: string; after: string }> = {
  waiting: {
    ends: ['playing', 'pause', 'ended', 'emptied', 'error'],
    during: 'Waiting for data',
    after: 'Waited for data',
  },
  stalled: {
    ends: ['progress', 'suspend', 'playing', 'emptied', 'abort', 'error', 'ended'],
    during: 'Download stalled',
    after: 'Download stalled',
  },
}

const took = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`)

function reference<T extends object>(value: T): Reference<T> {
  const Ref = (globalThis as { WeakRef?: new (target: T) => Reference<T> }).WeakRef
  return Ref ? new Ref(value) : { deref: () => value }
}

function detailOf(el: HTMLMediaElement, type: string): string {
  switch (type) {
    case 'volumechange':
      return `${Math.round(el.volume * 100)}%${el.muted ? ', muted' : ''}`
    case 'ratechange':
      return `${el.playbackRate}×`
    case 'durationchange':
      return formatClock(el.duration)
    case 'loadedmetadata':
    case 'resize': {
      const { videoWidth, videoHeight } = el as HTMLVideoElement
      return videoWidth ? `${videoWidth}×${videoHeight}` : ''
    }
    case 'error':
      return el.error ? describeError(el.error) : ''
    default:
      return ''
  }
}

function findPlayers(root: Document | ShadowRoot, found: HTMLMediaElement[]): void {
  root.querySelectorAll('*').forEach((el) => {
    if (el instanceof HTMLMediaElement) found.push(el)
    else if (el.shadowRoot) findPlayers(el.shadowRoot, found)
  })
}

/**
 * Starts recording the media players of the page: their events, failed `play()` calls and
 * how long they wait for data.
 *
 * Players in the document are noticed through their own events, players elsewhere (shadow
 * roots, detached `new Audio()`) when the page calls `play()`, and the rest by
 * {@link MediaRecorderHandle.scan}. It keeps up to 500 events and 200 messages for each of up
 * to 100 players and does not keep elements alive.
 *
 * @param ignore - Returns `true` for elements to leave out, such as hinano's own.
 * @returns The recorder. Call `dispose` to restore what it patched.
 *
 * @remarks
 * It wraps `HTMLMediaElement.prototype.play`, `URL.createObjectURL`, and the `addSourceBuffer`
 * and `changeType` methods of Media Source Extensions. From `play()` the page gets a promise that settles like the original one, so an unhandled rejection stays unhandled.
 *
 * @example
 * const recorder = createMediaRecorder()
 * recorder.list().forEach((player) => console.log(player.element(), player.events))
 * recorder.dispose()
 */
export function createMediaRecorder(
  ignore: (element: Element) => boolean = () => false,
): MediaRecorderHandle {
  const known = new WeakMap<HTMLMediaElement, Entry>()
  const mediaSources = new Map<string, Reference<MediaSource>>()
  const bufferTypes = new WeakMap<SourceBuffer, string>()
  const listeners = new Set<() => void>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let entries: Entry[] = []
  let nextId = 0
  let active = true

  const changed = () => listeners.forEach((listener) => listener())

  const addMessage = (entry: Entry, level: MediaMessage['level'], text: string): MediaMessage => {
    const message = { id: ++nextId, time: performance.now(), level, text }
    entry.messages.push(message)
    if (entry.messages.length > MAX_MESSAGES) entry.messages.shift()
    return message
  }

  const addEvent = ({ events }: Entry, type: string, position: number, detail: string) => {
    const time = performance.now()
    if (FREQUENT.includes(type)) {
      for (let i = events.length - 1; i >= 0 && FREQUENT.includes(events[i]!.type); i--) {
        const event = events[i]!
        if (event.type !== type) continue
        events[i] = { ...event, time, position, count: event.count + 1 }
        return
      }
    }
    events.push({ id: ++nextId, time, type, position, detail, count: 1 })
    if (events.length > MAX_EVENTS) events.shift()
  }

  const trackWaits = (entry: Entry, el: HTMLMediaElement, type: string) => {
    entry.waits.forEach(({ message, at }, kind) => {
      if (!WAITS[kind].ends.includes(type)) return
      entry.waits.delete(kind)
      const index = entry.messages.indexOf(message)
      if (index < 0) return
      const ms = performance.now() - message.time
      if (ms < MIN_WAIT) entry.messages.splice(index, 1)
      else entry.messages[index] = { ...message, text: `${WAITS[kind].after} for ${took(ms)}${at}` }
    })
    if ((type === 'waiting' || type === 'stalled') && !entry.waits.has(type)) {
      const at = ` at ${formatClock(el.currentTime)}`
      entry.waits.set(type, { at, message: addMessage(entry, 'warning', WAITS[type].during + at) })
    }
  }

  const checkAutoplay = (entry: Entry) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      const el = entry.element()
      if (entry.started || !el?.autoplay || !el.paused) return
      addMessage(
        entry,
        'warning',
        'The autoplay attribute did not start playback. The browser may have blocked it.',
      )
      changed()
    }, 1000)
    timers.add(timer)
  }

  const onEvent = (event: Event) => {
    const el = event.currentTarget as HTMLMediaElement
    const entry = known.get(el)
    if (!entry) return
    const { type } = event
    const target = event.target as Element
    if (target !== el) {
      if (type !== 'error') return
      const url = target.getAttribute('src') ?? ''
      addEvent(entry, type, el.currentTime, `<${target.localName}>`)
      addMessage(entry, 'error', `Could not load <${target.localName}> ${url.slice(0, 300)}`)
      changed()
      return
    }
    addEvent(entry, type, el.currentTime, detailOf(el, type))
    trackWaits(entry, el, type)
    if (type === 'play') entry.started = true
    else if (type === 'canplaythrough' && el.autoplay && !entry.started) checkAutoplay(entry)
    else if (type === 'error' && el.error) addMessage(entry, 'error', describeError(el.error))
    else if (type === 'encrypted') {
      const { initDataType } = event as MediaEncryptedEvent
      addMessage(entry, 'info', `Encrypted media (${initDataType || 'unknown'})`)
    } else if (type === 'waitingforkey') {
      addMessage(entry, 'warning', 'Waiting for a decryption key')
    }
    changed()
  }

  const unlisten = (el: HTMLMediaElement) =>
    EVENTS.forEach((type) => el.removeEventListener(type, onEvent, true))

  const trim = () => {
    if (entries.length < MAX_PLAYERS) return
    const index = entries.findIndex((entry) => {
      const el = entry.element()
      return !el || (!el.isConnected && el.paused)
    })
    const entry = index < 0 ? undefined : entries.splice(index, 1)[0]
    const el = entry?.element()
    if (!el) return
    unlisten(el)
    known.delete(el)
  }

  const track = (el: HTMLMediaElement) => {
    if (!active || known.has(el) || ignore(el)) return
    trim()
    const ref = reference(el)
    const entry: Entry = {
      id: ++nextId,
      kind: el.localName,
      element: () => ref.deref(),
      events: [],
      messages: [],
      started: !el.paused || el.played?.length > 0,
      waits: new Map(),
    }
    known.set(el, entry)
    entries.push(entry)
    EVENTS.forEach((type) => el.addEventListener(type, onEvent, true))
    if (el.error) addMessage(entry, 'error', describeError(el.error))
    changed()
  }

  const scanAll = () => scan()

  const onDiscover = (event: Event) => {
    const target = event.target as Element
    const el = target.localName === 'source' ? target.parentElement : target
    if (el instanceof HTMLMediaElement) track(el)
  }

  const scan = (deep = true) => {
    const found: HTMLMediaElement[] = []
    if (deep) findPlayers(document, found)
    else document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((el) => found.push(el))
    found.forEach(track)
  }

  const rejected = (el: HTMLMediaElement, reason: unknown) => {
    const entry = known.get(el)
    if (!active || !entry) return
    const { name = 'Error', message = String(reason) } = (reason ?? {}) as Partial<Error>
    const what = name === 'NotAllowedError' ? 'play() was blocked' : 'play() failed'
    addMessage(entry, name === 'AbortError' ? 'warning' : 'error', `${what}: ${message}`)
    changed()
  }

  const undo = [
    patchMethod(
      HTMLMediaElement.prototype,
      'play',
      (original) =>
        function play(this: HTMLMediaElement, ...args: []) {
          try {
            if (this instanceof HTMLMediaElement) track(this)
          } catch {}
          const result: Promise<void> | undefined = Reflect.apply(original, this, args)
          if (!active || !result || !known.has(this)) return result as Promise<void>
          return result.then(undefined, (reason: unknown) => {
            rejected(this, reason)
            throw reason
          })
        },
    ),
  ]
  if (typeof URL.createObjectURL === 'function') {
    undo.push(
      patchMethod(
        URL,
        'createObjectURL',
        (original) =>
          function createObjectURL(this: typeof URL, ...args: [Blob | MediaSource]) {
            const url: string = Reflect.apply(original, this, args)
            const [source] = args
            if (active && 'sourceBuffers' in source) mediaSources.set(url, reference(source))
            return url
          },
      ),
    )
  }

  const globals = globalThis as unknown as Record<string, { prototype: MediaSource } | undefined>
  for (const name of ['MediaSource', 'ManagedMediaSource']) {
    const proto = globals[name]?.prototype
    if (!proto || !Object.prototype.hasOwnProperty.call(proto, 'addSourceBuffer')) continue
    undo.push(
      patchMethod(
        proto,
        'addSourceBuffer',
        (original) =>
          function addSourceBuffer(this: MediaSource, ...args: [string]) {
            const buffer: SourceBuffer = Reflect.apply(original, this, args)
            if (active && buffer) bufferTypes.set(buffer, String(args[0]))
            return buffer
          },
      ),
    )
  }
  const buffers = (globalThis as { SourceBuffer?: typeof SourceBuffer }).SourceBuffer?.prototype
  if (buffers && Object.prototype.hasOwnProperty.call(buffers, 'changeType')) {
    undo.push(
      patchMethod(
        buffers,
        'changeType',
        (original) =>
          function changeType(this: SourceBuffer, ...args: [string]) {
            Reflect.apply(original, this, args)
            if (active) bufferTypes.set(this, String(args[0]))
          },
      ),
    )
  }

  DISCOVER.forEach((type) => document.addEventListener(type, onDiscover, true))
  scan()
  if (document.readyState !== 'complete') {
    document.addEventListener('DOMContentLoaded', scanAll)
    window.addEventListener('load', scanAll)
  }

  return {
    list: () => (entries = entries.filter((entry) => entry.element())),
    scan,
    track,
    mediaSource: (url) => mediaSources.get(url)?.deref(),
    bufferType: (buffer) => bufferTypes.get(buffer),
    clear(record, what) {
      const entry = record as Entry
      entry[what] = []
      if (what === 'messages') entry.waits.clear()
      changed()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      active = false
      undo.forEach((restore) => restore())
      DISCOVER.forEach((type) => document.removeEventListener(type, onDiscover, true))
      document.removeEventListener('DOMContentLoaded', scanAll)
      window.removeEventListener('load', scanAll)
      timers.forEach((timer) => clearTimeout(timer))
      entries.forEach((entry) => {
        const el = entry.element()
        if (el) unlisten(el)
      })
      entries = []
      mediaSources.clear()
      listeners.clear()
    },
  }
}
