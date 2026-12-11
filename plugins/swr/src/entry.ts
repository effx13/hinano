/** What SWR 2 stores in its cache for one key. Every field is optional. */
export interface SwrEntry {
  data?: unknown
  error?: unknown
  isValidating?: boolean
  isLoading?: boolean
  _k?: unknown
  _l?: number
}

/** Where a key stands: `fresh` has data, `idle` has neither data nor an error. */
export type SwrState = 'fresh' | 'validating' | 'error' | 'idle'

/** Which SWR hook a key belongs to: `useSWR`, `useSWRInfinite` or `useSWRSubscription`. */
export type SwrKind = 'key' | 'infinite' | 'subscription'

/** One observed change of a key. */
export interface SwrChange {
  /** `Date.now()` when it ended. */
  readonly time: number
  /**
   * `updated` and `unchanged` end a request, with new or deeply equal data. `error` ends a
   * failed one. `mutated` is data written without a request.
   */
  readonly kind: 'updated' | 'unchanged' | 'error' | 'mutated'
  /** How long the request took, when its start was seen. */
  readonly duration?: number
}

/** What is known about a key beyond its current entry. */
export interface SwrTrack {
  entry: SwrEntry
  startedAt?: number
  updatedAt?: number
  /** Oldest first. */
  changes: SwrChange[]
}

const MAX_CHANGES = 30
const PREFIX = /^\$(inf|sub)\$/

/** Reads a cache value as an entry. Anything but an object is taken as data. */
export function toEntry(value: unknown): SwrEntry {
  return typeof value === 'object' && value ? value : { data: value }
}

export function stateOf(entry: SwrEntry): SwrState {
  if (entry.isValidating) return 'validating'
  if (entry.error !== undefined) return 'error'
  return entry.data === undefined ? 'idle' : 'fresh'
}

export function kindOf(key: string): SwrKind {
  const prefix = PREFIX.exec(key)?.[1]
  if (!prefix) return 'key'
  return prefix === 'inf' ? 'infinite' : 'subscription'
}

export function stripPrefix(key: string): string {
  return key.replace(PREFIX, '')
}

/**
 * Text for a key: strings without SWR's `$inf$` and `$sub$` prefixes, arrays and objects as
 * JSON.
 *
 * @param key - Serialized key.
 * @param argument - Key as the app passed it, when known.
 */
export function nameOf(key: string, argument: unknown): string {
  if (typeof argument === 'object' && argument) {
    try {
      const json = JSON.stringify(argument, (_, value) => {
        if (typeof value === 'function') return 'ƒ()'
        return typeof value === 'bigint' ? `${value}n` : value
      })
      if (json) return json.length > 300 ? `${json.slice(0, 299)}…` : json
    } catch {}
  }
  return stripPrefix(key)
}

export function createTrack(entry: SwrEntry, now?: number): SwrTrack {
  const track: SwrTrack = { entry, changes: [] }
  if (entry.isValidating) track.startedAt = now
  return track
}

function record(track: SwrTrack, change: SwrChange) {
  track.changes.push(change)
  if (track.changes.length > MAX_CHANGES) track.changes.shift()
  track.updatedAt = change.time
}

/**
 * Moves a track to the key's current entry and records what happened in between.
 *
 * @param track - Track to update in place.
 * @param entry - Current entry. SWR replaces the object on every write.
 * @param now - Current time.
 * @returns Whether the entry is a different one.
 */
export function advance(track: SwrTrack, entry: SwrEntry, now: number): boolean {
  const before = track.entry
  if (entry === before) return false
  track.entry = entry

  const changed = entry.data !== before.data
  if (before.isValidating && !entry.isValidating) {
    const duration = track.startedAt === undefined ? undefined : now - track.startedAt
    track.startedAt = undefined
    const kind = entry.error !== undefined ? 'error' : changed ? 'updated' : 'unchanged'
    record(track, { time: now, kind, duration })
  } else {
    if (changed) record(track, { time: now, kind: 'mutated' })
    if (entry.isValidating && !before.isValidating) track.startedAt = now
  }
  return true
}
