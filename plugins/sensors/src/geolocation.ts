import { replaceProperty } from '@hinano/agent'

/** A named place offered as a location preset. */
export interface Place {
  name: string
  latitude: number
  longitude: number
}

/** Location presets, like Chrome's Sensors panel. */
export const PLACES: readonly Place[] = [
  { name: 'Berlin', latitude: 52.52, longitude: 13.405 },
  { name: 'London', latitude: 51.5074, longitude: -0.1278 },
  { name: 'Moscow', latitude: 55.7558, longitude: 37.6173 },
  { name: 'Mountain View', latitude: 37.3861, longitude: -122.0839 },
  { name: 'Mumbai', latitude: 19.076, longitude: 72.8777 },
  { name: 'New York', latitude: 40.7128, longitude: -74.006 },
  { name: 'San Francisco', latitude: 37.7749, longitude: -122.4194 },
  { name: 'São Paulo', latitude: -23.5505, longitude: -46.6333 },
  { name: 'Seoul', latitude: 37.5665, longitude: 126.978 },
  { name: 'Shanghai', latitude: 31.2304, longitude: 121.4737 },
  { name: 'Tokyo', latitude: 35.6762, longitude: 139.6503 },
]

/**
 * What the page sees instead of the real location: a fixed position, or an error with
 * `POSITION_UNAVAILABLE` (`unavailable`) or `PERMISSION_DENIED` (`denied`).
 */
export type GeoOverride =
  | { kind: 'position'; latitude: number; longitude: number; accuracy: number }
  | { kind: 'unavailable' }
  | { kind: 'denied' }

/** Controls the patched `navigator.geolocation`. */
export interface GeolocationOverride {
  /**
   * Changes what the page sees and notifies every watcher registered since the patch. Pass
   * nothing to let real positions through again: paused watches are started again and keep
   * the ids the page already holds.
   */
  set(value?: GeoOverride): void
  /**
   * Lets real positions through and puts the original methods back. `clearWatch` stays
   * patched for as long as the page holds a watch id that differs from the browser's, so
   * those watches can still be cleared, and is put back when the last one is.
   */
  restore(): void
}

function build(proto: object | undefined, values: Record<string, unknown>): object {
  const target = Object.create(proto ?? Object.prototype)
  for (const key of Object.keys(values)) {
    Object.defineProperty(target, key, { value: values[key], enumerable: true })
  }
  return target
}

const globals = globalThis as unknown as Record<string, { prototype: object } | undefined>

/**
 * Creates a `GeolocationPosition` the page cannot tell from a real one by `instanceof`.
 *
 * @param place - Coordinates and accuracy in meters.
 * @param timestamp - Milliseconds since the epoch.
 * @returns The position object.
 */
export function createPosition(
  place: { latitude: number; longitude: number; accuracy: number },
  timestamp = Date.now(),
): GeolocationPosition {
  const plain = {
    latitude: place.latitude,
    longitude: place.longitude,
    accuracy: place.accuracy,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  }
  const coords = build(globals.GeolocationCoordinates?.prototype, {
    ...plain,
    toJSON: () => ({ ...plain }),
  })
  return build(globals.GeolocationPosition?.prototype, {
    coords,
    timestamp,
    toJSON: () => ({ coords: { ...plain }, timestamp }),
  }) as GeolocationPosition
}

/**
 * Creates a `GeolocationPositionError` with the standard code constants.
 *
 * @param code - `1` permission denied, `2` position unavailable, `3` timeout.
 * @returns The error object.
 */
export function createPositionError(code: 1 | 2 | 3): GeolocationPositionError {
  const message = ['', 'User denied Geolocation', 'Position update is unavailable', 'Timeout'][code]
  return build(globals.GeolocationPositionError?.prototype, {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  }) as GeolocationPositionError
}

interface Watcher {
  success: PositionCallback
  error?: PositionErrorCallback | null
  options?: PositionOptions
  native?: number
}

/**
 * Patches `getCurrentPosition`, `watchPosition` and `clearWatch` of a `Geolocation` object so
 * the page receives an overridden position or error while one is set. Calls go to the real
 * methods while nothing is set. Real watches are paused while an override is active, so the
 * browser does not ask for permission for a position the page will not see.
 *
 * @param geo - Usually `navigator.geolocation`.
 * @returns The controller. Keep one for as long as overrides may be switched on and off:
 * it is what maps the watch ids the page holds to the browser's.
 *
 * @remarks
 * Callbacks run asynchronously, like real ones, and not at all for a watch cleared in the
 * meantime. Watches registered before the patch keep receiving real positions, since they
 * cannot be reached.
 *
 * @example
 * const override = overrideGeolocation(navigator.geolocation)
 * override.set({ kind: 'position', latitude: 37.5665, longitude: 126.978, accuracy: 150 })
 * override.set()
 * override.restore()
 */
export function overrideGeolocation(geo: Geolocation): GeolocationOverride {
  const real = {
    get: geo.getCurrentPosition,
    watch: geo.watchPosition,
    clear: geo.clearWatch,
  }
  const watchers = new Map<number, Watcher>()
  let value: GeoOverride | undefined
  let lastId = 0x3fff0000
  let restored = false

  const answer = (
    current: GeoOverride,
    success: PositionCallback,
    error?: PositionErrorCallback | null,
  ) => {
    if (current.kind === 'position') success(createPosition(current))
    else if (typeof error === 'function')
      error(createPositionError(current.kind === 'denied' ? 1 : 2))
  }

  const notify = (id: number, watcher: Watcher) => {
    const current = value!
    setTimeout(() => {
      if (value === current && watchers.get(id) === watcher) {
        answer(current, watcher.success, watcher.error)
      }
    })
  }

  const start = (watcher: Watcher) =>
    real.watch.call(geo, watcher.success, watcher.error, watcher.options)

  const restoreGet = replaceProperty(
    geo,
    'getCurrentPosition',
    function (this: Geolocation, ...args: Parameters<Geolocation['getCurrentPosition']>) {
      const current = value
      if (!current || typeof args[0] !== 'function') return real.get.apply(this, args)
      setTimeout(() => answer(current, args[0], args[1]))
    },
  )

  const restoreWatch = replaceProperty(
    geo,
    'watchPosition',
    function (this: Geolocation, ...args: Parameters<Geolocation['watchPosition']>) {
      const [success, error, options] = args
      if (typeof success !== 'function') return real.watch.apply(this, args)
      const watcher: Watcher = { success, error, options }
      if (value) {
        const id = ++lastId
        watchers.set(id, watcher)
        notify(id, watcher)
        return id
      }
      const id = start(watcher)
      watcher.native = id
      watchers.set(id, watcher)
      return id
    },
  )

  const restoreClear = replaceProperty(geo, 'clearWatch', function (this: Geolocation, id: number) {
    const watcher = watchers.get(id)
    if (!watcher) return real.clear.call(this, id)
    watchers.delete(id)
    if (watcher.native !== undefined) real.clear.call(this, watcher.native)
    if (restored && !watchers.size) restoreClear()
  })

  const set = (next?: GeoOverride) => {
    if (restored) return
    value = next
    for (const [id, watcher] of watchers) {
      if (next) {
        if (watcher.native !== undefined) real.clear.call(geo, watcher.native)
        watcher.native = undefined
        notify(id, watcher)
      } else if (watcher.native === undefined) {
        watcher.native = start(watcher)
      }
    }
  }

  return {
    set,
    restore() {
      if (restored) return
      set()
      restored = true
      restoreGet()
      restoreWatch()
      for (const [id, watcher] of watchers) if (watcher.native === id) watchers.delete(id)
      if (!watchers.size) restoreClear()
    },
  }
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/**
 * Checks a stored value and returns it as an override, with coordinates clamped to valid
 * ranges, or `undefined` when it is not one.
 *
 * @param value - Anything, usually parsed from storage.
 * @returns The override, or `undefined`.
 */
export function parseOverride(value: unknown): GeoOverride | undefined {
  const item = value as Record<string, unknown> | null | undefined
  if (item?.kind === 'unavailable' || item?.kind === 'denied') return { kind: item.kind }
  if (item?.kind !== 'position' || !finite(item.latitude) || !finite(item.longitude)) return
  return {
    kind: 'position',
    latitude: Math.max(-90, Math.min(90, item.latitude)),
    longitude: Math.max(-180, Math.min(180, item.longitude)),
    accuracy: finite(item.accuracy) && item.accuracy >= 0 ? item.accuracy : 150,
  }
}

/**
 * Reads coordinates copied from a map: two decimal numbers, latitude first, separated by a
 * comma or space, optionally in parentheses.
 *
 * @param text - Text such as `37.5665, 126.9780`.
 * @returns The coordinates, or `undefined` for anything else or out of range.
 *
 * @example
 * parseCoordinates('(37.5665, 126.978)') // { latitude: 37.5665, longitude: 126.978 }
 */
export function parseCoordinates(
  text: string,
): { latitude: number; longitude: number } | undefined {
  const parts = text
    .trim()
    .replace(/^\(|\)$/g, '')
    .trim()
    .split(/\s+|,/)
    .filter(Boolean)
  // "52,5" is one number with a decimal comma.
  if (parts.length !== 2 || !/[\s.]/.test(text.trim())) return undefined
  if (!parts.every((part) => /^[+-]?\d+(?:\.\d+)?$/.test(part))) return undefined
  const [latitude, longitude] = parts.map(Number) as [number, number]
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined
  return { latitude, longitude }
}
