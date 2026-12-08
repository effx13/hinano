import { createStorage } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import { overrideGeolocation, parseOverride } from './geolocation'
import type { GeoOverride, GeolocationOverride } from './geolocation'
import { dispatchOrientation, normalize } from './orientation'
import type { Orientation } from './orientation'

/** Page-side state of the Sensors plugin, shared by `setup` and the panel. */
export interface Sensors {
  geolocationSupported: boolean
  geolocation: Accessor<GeoOverride | undefined>
  setGeolocation(value?: GeoOverride): void
  orientation: Accessor<Orientation | undefined>
  setOrientation(value?: Partial<Orientation>): void
  motion: Accessor<boolean>
  setMotion(value: boolean): void
  real: Accessor<Orientation | undefined>
  watchReal(): () => void
  dispose(): void
}

const TYPES = ['deviceorientation', 'deviceorientationabsolute', 'devicemotion']
const HEARTBEAT = 500

/** Applies the saved overrides to `win` and returns the controller that changes them. */
export function createSensors(win: Window & typeof globalThis): Sensors {
  const storage = createStorage('sensors')
  const [geolocation, setGeo] = createSignal<GeoOverride | undefined>()
  const [orientation, setOrient] = createSignal<Orientation | undefined>()
  const [motion, setMot] = createSignal(storage.get<unknown>('motion', false) === true)
  const [real, setReal] = createSignal<Orientation | undefined>()

  let geo: GeolocationOverride | undefined
  const target = win.navigator.geolocation as Geolocation | undefined
  let watching = 0
  let listening = false
  let timer: ReturnType<typeof setInterval> | undefined

  const onEvent = (event: Event) => {
    if (!event.isTrusted) return
    if (event.type === 'deviceorientation') {
      const { alpha, beta, gamma } = event as DeviceOrientationEvent
      if (alpha !== null || beta !== null || gamma !== null) {
        setReal({ alpha: alpha ?? 0, beta: beta ?? 0, gamma: gamma ?? 0 })
      }
    }
    if (orientation() && (event.type !== 'devicemotion' || motion())) {
      event.stopImmediatePropagation()
    }
  }

  const sync = () => {
    const want = watching > 0 || !!orientation()
    if (want !== listening) {
      for (const type of TYPES) {
        if (want) win.addEventListener(type, onEvent, { capture: true, passive: true })
        else win.removeEventListener(type, onEvent, { capture: true })
      }
      listening = want
    }
    clearInterval(timer)
    timer = undefined
    const value = orientation()
    if (!value) return
    const fire = () => dispatchOrientation(win, value, motion())
    fire()
    timer = setInterval(fire, HEARTBEAT)
  }

  const setGeolocation = (value?: GeoOverride) => {
    setGeo(value)
    storage.set('geolocation', value ?? null)
    if (!target) return
    if (value && !geo) geo = overrideGeolocation(target)
    if (value) geo!.set(value)
    else {
      geo?.restore()
      geo = undefined
    }
  }

  const setOrientation = (value?: Partial<Orientation>) => {
    const next = value && normalize(value)
    setOrient(next)
    storage.set('orientation', next ?? null)
    sync()
  }

  const savedGeo = parseOverride(storage.get('geolocation', null))
  if (savedGeo) setGeolocation(savedGeo)
  const savedOrientation = storage.get<Partial<Orientation> | null>('orientation', null)
  if (savedOrientation && typeof savedOrientation === 'object') setOrientation(savedOrientation)

  return {
    geolocationSupported: !!target,
    geolocation,
    setGeolocation,
    orientation,
    setOrientation,
    motion,
    setMotion(value) {
      setMot(value)
      storage.set('motion', value)
      sync()
    },
    real,
    watchReal() {
      watching++
      sync()
      let done = false
      return () => {
        if (done) return
        done = true
        watching--
        sync()
      }
    },
    dispose() {
      geo?.restore()
      geo = undefined
      watching = 0
      setOrient(undefined)
      sync()
    },
  }
}
