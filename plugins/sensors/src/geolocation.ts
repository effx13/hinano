import { replace } from './patch'

/** A named place offered as a location preset. */
export interface Place {
  name: string
  latitude: number
  longitude: number
}

/** Location presets, like Chrome's Sensors panel. */
export const PLACES: readonly Place[] = [
  { name: 'Seoul', latitude: 37.5665, longitude: 126.978 },
  { name: 'Tokyo', latitude: 35.6762, longitude: 139.6503 },
  { name: 'London', latitude: 51.5074, longitude: -0.1278 },
  { name: 'Berlin', latitude: 52.52, longitude: 13.405 },
  { name: 'San Francisco', latitude: 37.7749, longitude: -122.4194 },
  { name: 'New York', latitude: 40.7128, longitude: -74.006 },
  { name: 'São Paulo', latitude: -23.5505, longitude: -46.6333 },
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
   * nothing to let real positions through again.
   */
  set(value?: GeoOverride): void
  /** Removes the patch and puts the original methods back. */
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
 * @returns The controller.
 *
 * @remarks
 * Callbacks run asynchronously, like real ones. Watches registered before the patch keep
 * receiving real positions, since they cannot be reached.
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

  const deliver = (success: PositionCallback, error?: PositionErrorCallback | null) => {
    const current = value!
    setTimeout(() => {
      if (current.kind === 'position') success(createPosition(current))
      else error?.(createPositionError(current.kind === 'denied' ? 1 : 2))
    })
  }

  const start = (watcher: Watcher) =>
    real.watch.call(geo, watcher.success, watcher.error, watcher.options)

  const restores = [
    replace(
      geo,
      'getCurrentPosition',
      function (this: Geolocation, ...args: Parameters<Geolocation['getCurrentPosition']>) {
        if (!value || typeof args[0] !== 'function') return real.get.apply(this, args)
        deliver(args[0], args[1])
      },
    ),
    replace(
      geo,
      'watchPosition',
      function (this: Geolocation, ...args: Parameters<Geolocation['watchPosition']>) {
        const [success, error, options] = args
        if (typeof success !== 'function') return real.watch.apply(this, args)
        const watcher: Watcher = { success, error, options }
        if (value) {
          watchers.set(++lastId, watcher)
          deliver(success, error)
          return lastId
        }
        const id = start(watcher)
        watcher.native = id
        watchers.set(id, watcher)
        return id
      },
    ),
    replace(geo, 'clearWatch', function (this: Geolocation, id: number) {
      const watcher = watchers.get(id)
      watchers.delete(id)
      real.clear.call(this, watcher ? (watcher.native ?? -1) : id)
    }),
  ]

  const set = (next?: GeoOverride) => {
    value = next
    for (const watcher of watchers.values()) {
      if (next) {
        if (watcher.native !== undefined) real.clear.call(geo, watcher.native)
        watcher.native = undefined
        deliver(watcher.success, watcher.error)
      } else if (watcher.native === undefined) {
        watcher.native = start(watcher)
      }
    }
  }

  return {
    set,
    restore() {
      set()
      for (const restore of restores) restore()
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
