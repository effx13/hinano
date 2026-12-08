/** Device orientation in degrees, as in `DeviceOrientationEvent`. */
export interface Orientation {
  alpha: number
  beta: number
  gamma: number
}

/** Orientation presets, like Chrome's Sensors panel. */
export const ORIENTATIONS: ReadonlyArray<{ name: string; value: Orientation }> = [
  { name: 'Portrait upright', value: { alpha: 0, beta: 90, gamma: 0 } },
  { name: 'Portrait upside down', value: { alpha: 180, beta: -90, gamma: 0 } },
  { name: 'Landscape left', value: { alpha: 90, beta: 0, gamma: -90 } },
  { name: 'Landscape right', value: { alpha: 270, beta: 0, gamma: 90 } },
  { name: 'Display up', value: { alpha: 0, beta: 0, gamma: 0 } },
  { name: 'Display down', value: { alpha: 0, beta: -180, gamma: 0 } },
]

/** Standard gravity in m/s². */
export const G = 9.80665

const round = (value: number) => Math.round(value * 1000) / 1000

function wrap(value: number, min: number, size: number): number {
  const shifted = (((value - min) % size) + size) % size
  return shifted + min
}

const num = (input: unknown) => (typeof input === 'number' && Number.isFinite(input) ? input : 0)

/**
 * Brings angles into the ranges events use: alpha [0, 360), beta [-180, 180) and gamma
 * [-90, 90]. Non-numbers become `0`.
 *
 * @param value - Angles in degrees.
 * @returns The normalized angles.
 */
export function normalize(value: Partial<Orientation>): Orientation {
  return {
    alpha: wrap(num(value.alpha), 0, 360),
    beta: wrap(num(value.beta), -180, 360),
    gamma: Math.max(-90, Math.min(90, num(value.gamma))),
  }
}

/**
 * The `accelerationIncludingGravity` a device at rest would report in this orientation.
 * Lying flat with the display up it is `{ x: 0, y: 0, z: 9.81 }`, upright in portrait
 * `{ x: 0, y: 9.81, z: 0 }`.
 *
 * @param value - Orientation in degrees. Alpha does not matter.
 * @returns Acceleration in m/s² along the device axes.
 */
export function gravity(value: Orientation): { x: number; y: number; z: number } {
  const beta = (value.beta * Math.PI) / 180
  const gamma = (value.gamma * Math.PI) / 180
  return {
    x: round(-G * Math.cos(beta) * Math.sin(gamma)) || 0,
    y: round(G * Math.sin(beta)) || 0,
    z: round(G * Math.cos(beta) * Math.cos(gamma)) || 0,
  }
}

function createEvent(
  win: Window,
  name: string,
  type: string,
  init: Record<string, unknown>,
): Event {
  const Ctor = (win as unknown as Record<string, typeof Event | undefined>)[name]
  let event: Event | undefined
  try {
    if (typeof Ctor === 'function') event = new Ctor(type, init as EventInit)
  } catch {}
  event ??= new (win as unknown as { Event: typeof Event }).Event(type)
  // The iOS-only compass heading is only added where the browser has it.
  for (const key of Object.keys(init)) {
    const known = key !== 'webkitCompassHeading' || key in event
    if (known && (event as unknown as Record<string, unknown>)[key] == null && init[key] != null) {
      Object.defineProperty(event, key, { value: init[key], enumerable: true })
    }
  }
  return event
}

/**
 * Dispatches synthetic `deviceorientation` (and `deviceorientationabsolute` where the
 * browser has it) on `win`, plus `devicemotion` at rest when `motion` is set. iOS pages also
 * get `webkitCompassHeading`.
 *
 * @param win - Window to dispatch on.
 * @param value - Orientation in degrees.
 * @param motion - Also dispatch `devicemotion`.
 */
export function dispatchOrientation(win: Window, value: Orientation, motion = false): void {
  const init = { ...value, absolute: false, webkitCompassHeading: (360 - value.alpha) % 360 }
  win.dispatchEvent(createEvent(win, 'DeviceOrientationEvent', 'deviceorientation', init))
  if ('ondeviceorientationabsolute' in win) {
    win.dispatchEvent(
      createEvent(win, 'DeviceOrientationEvent', 'deviceorientationabsolute', {
        ...value,
        absolute: true,
      }),
    )
  }
  if (!motion) return
  win.dispatchEvent(
    createEvent(win, 'DeviceMotionEvent', 'devicemotion', {
      acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: gravity(value),
      rotationRate: { alpha: 0, beta: 0, gamma: 0 },
      interval: 16,
    }),
  )
}
