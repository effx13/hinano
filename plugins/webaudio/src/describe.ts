import { kindOf } from './tracker'
import type { ContextInfo, NodeInfo } from './tracker'

type Loose = Record<PropertyKey, unknown>

/**
 * Formats a number for the panel, at most five significant digits.
 *
 * @param value - The number. The float limits Web Audio uses for "no limit" become ∞.
 */
export function formatNumber(value: number): string {
  if (Math.abs(value) > 3.4e38) return value < 0 ? '−∞' : '∞'
  return String(Number(value.toPrecision(5))).replace('-', '−')
}

/**
 * Formats a time in seconds as milliseconds, for latencies.
 *
 * @param value - Seconds, or `undefined` where the browser does not report it.
 */
export function formatLatency(value: number | undefined): string {
  return typeof value === 'number' ? `${Number((value * 1000).toFixed(1))} ms` : '–'
}

/**
 * The name shown for a node, with its number, such as `Gain 2`.
 *
 * @param info - A node of a graph.
 */
export function nameOf(info: NodeInfo): string {
  return info.id ? `${info.kind} ${info.id}` : 'Destination'
}

/**
 * The values that matter most for a node, on one line.
 *
 * @param node - Any audio node.
 * @returns For example `sine 440 Hz`, or an empty string.
 */
export function summarize(node: AudioNode): string {
  const any = node as unknown as Loose & Record<string, AudioParam>
  const param = (name: string) => formatNumber(any[name]!.value)
  switch (kindOf(node)) {
    case 'Oscillator':
    case 'BiquadFilter':
      return `${String(any.type)} ${param('frequency')} Hz`
    case 'Gain':
      return param('gain')
    case 'Delay':
      return `${param('delayTime')} s`
    case 'StereoPanner':
      return `pan ${param('pan')}`
    case 'ConstantSource':
      return param('offset')
    case 'DynamicsCompressor':
      return `${param('threshold')} dB`
    case 'AudioBufferSource': {
      const buffer = any.buffer as unknown as AudioBuffer | null
      if (!buffer) return 'no buffer'
      return `${formatNumber(buffer.duration)} s${any.loop ? ' loop' : ''}`
    }
    case 'MediaElementAudioSource': {
      const media = any.mediaElement as unknown as HTMLMediaElement
      return `${media.localName} ${media.paused ? 'paused' : 'playing'}`
    }
    default:
      return ''
  }
}

const FIELDS = [
  'type',
  'loop',
  'loopStart',
  'loopEnd',
  'normalize',
  'oversample',
  'fftSize',
  'smoothingTimeConstant',
  'reduction',
  'panningModel',
  'distanceModel',
  'bufferSize',
  'maxChannelCount',
]

/**
 * Everything about a node that is not a parameter.
 *
 * @param info - A node of a graph.
 * @returns Label and value pairs.
 */
export function propertiesOf(info: NodeInfo): Array<[string, string]> {
  const { node } = info
  if (!node) return []
  const any = node as unknown as Loose
  const rows: Array<[string, string]> = []
  if (info.source) rows.push(['state', info.source])
  for (const field of FIELDS) {
    const value = any[field]
    if (typeof value === 'number') rows.push([field, formatNumber(value)])
    else if (typeof value === 'string' || typeof value === 'boolean') {
      rows.push([field, String(value)])
    }
  }
  if ('buffer' in node) {
    const buffer = any.buffer as AudioBuffer | null
    const text =
      buffer &&
      `${formatNumber(buffer.duration)} s, ${buffer.numberOfChannels} ch, ${buffer.sampleRate} Hz`
    rows.push(['buffer', text || 'none'])
  }
  if ('curve' in node) {
    const curve = any.curve as Float32Array | null
    rows.push(['curve', curve ? `${curve.length} points` : 'none'])
  }
  const media = any.mediaElement as HTMLMediaElement | undefined
  if (media) {
    rows.push(
      ['mediaElement', media.currentSrc || media.localName],
      ['muted', String(media.muted)],
      ['volume', formatNumber(media.volume)],
    )
  }
  rows.push(
    ['inputs', String(node.numberOfInputs)],
    ['outputs', String(node.numberOfOutputs)],
    ['channelCount', `${node.channelCount} (${node.channelCountMode})`],
    ['interpretation', node.channelInterpretation],
  )
  return rows
}

/** What {@link explain} needs to know about a context. */
export interface Situation extends Pick<ContextInfo, 'offline' | 'suspendedBy'> {
  /** The context's `state`, including `interrupted`. */
  state: string
  /** The page runs on an iPhone or iPad. */
  ios: boolean
  /** The context says it runs, but `currentTime` stands still. */
  stuck: boolean
}

/**
 * Says in plain words why a context is silent and what to do about it.
 *
 * @param situation - State of the context.
 * @returns One or two sentences, or an empty string when nothing is wrong.
 */
export function explain(situation: Situation): string {
  const { state, offline, suspendedBy, ios, stuck } = situation
  if (offline) return ''
  if (state === 'closed') return 'A closed context cannot be used again.'
  if (state === 'interrupted') {
    return 'The system took the audio away: a call, Siri, a locked screen or another app. When that ends, the page has to call resume(), sometimes from a tap.'
  }
  if (state === 'suspended') {
    if (suspendedBy === 'page') return 'The page called suspend().'
    if (suspendedBy === 'devtools') return 'Suspended from this panel.'
    return 'No sound: browsers block audio until the user taps or presses a key. Call resume() directly in that event handler, not in a timer or after a fetch.'
  }
  if (stuck) {
    return 'The state is running, but the clock does not move, so nothing plays. Suspend and resume the context, or close it and create a new one.'
  }
  return ios
    ? 'If you hear nothing, check the ring/silent switch: iOS mutes Web Audio with it.'
    : ''
}

/**
 * Whether the page runs on an iPhone, iPad or iPod, also when an iPad poses as a Mac.
 *
 * @param nav - The page's `navigator`.
 */
export function isIos(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  return (
    /iP(hone|ad|od)/.test(nav.userAgent) || (/Mac/.test(nav.userAgent) && nav.maxTouchPoints > 1)
  )
}

/** Loudness of a block of samples, in dBFS. Silence is `-Infinity`. */
export interface Level {
  /** Loudest sample. */
  peak: number
  /** Average loudness. */
  rms: number
}

const toDb = (value: number) => 20 * Math.log10(value)

/**
 * Measures a block of samples.
 *
 * @param samples - Samples where ±1 is full scale.
 */
export function measure(samples: ArrayLike<number>): Level {
  let peak = 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const value = Math.abs(samples[i]!)
    if (value > peak) peak = value
    sum += value * value
  }
  return { peak: toDb(peak), rms: toDb(Math.sqrt(sum / (samples.length || 1))) }
}

/**
 * Formats a level.
 *
 * @param db - Decibels relative to full scale.
 */
export function formatDb(db: number): string {
  return db === -Infinity ? 'silent' : `${db.toFixed(1).replace('-', '−')} dB`
}
