import type { PluginContext } from '@hinano/plugin-kit'
import { KeyValueList } from '@hinano/ui/layout'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import type { Sensors } from './controller'
import { parseCoordinates, PLACES } from './geolocation'
import type { GeoOverride } from './geolocation'
import { localeInfo } from './locale'
import { ORIENTATIONS } from './orientation'
import type { Orientation } from './orientation'

type Permission = () => Promise<string>

const CLOCK_MS = 1000

const AXES = [
  { key: 'alpha', label: 'Alpha (α)', min: 0, max: 359 },
  { key: 'beta', label: 'Beta (β)', min: -180, max: 179 },
  { key: 'gamma', label: 'Gamma (γ)', min: -90, max: 90 },
] as const

function choiceOf(value: GeoOverride | undefined): string {
  if (!value) return 'none'
  if (value.kind !== 'position') return value.kind
  const index = PLACES.findIndex(
    (place) => place.latitude === value.latitude && place.longitude === value.longitude,
  )
  return index < 0 ? 'other' : String(index)
}

function sameAngles(a: Orientation, b: Orientation) {
  return a.alpha === b.alpha && a.beta === b.beta && a.gamma === b.gamma
}

function Location(props: { sensors: Sensors }) {
  const s = props.sensors
  const position = () => {
    const value = s.geolocation()
    return value?.kind === 'position' ? value : undefined
  }

  // Keeps "Other…" picked while its coordinates still equal a preset's.
  const [other, setOther] = createSignal(false)
  const shown = () => (position() && other() ? 'other' : choiceOf(s.geolocation()))

  const choose = (choice: string) => {
    setOther(choice === 'other')
    if (choice === 'none') return s.setGeolocation()
    if (choice === 'unavailable' || choice === 'denied') return s.setGeolocation({ kind: choice })
    const place = PLACES[Number(choice)] ?? position() ?? { latitude: 0, longitude: 0 }
    s.setGeolocation({
      kind: 'position',
      latitude: place.latitude,
      longitude: place.longitude,
      accuracy: position()?.accuracy ?? 150,
    })
  }

  const edit = (key: 'latitude' | 'longitude' | 'accuracy', text: string) => {
    const current = position()
    const number = Number(text)
    if (!current || text.trim() === '' || !Number.isFinite(number)) return
    const limit = key === 'latitude' ? 90 : key === 'longitude' ? 180 : Infinity
    const low = key === 'accuracy' ? 0 : -limit
    s.setGeolocation({ ...current, [key]: Math.max(low, Math.min(limit, number)) })
  }

  const paste = (event: ClipboardEvent) => {
    const current = position()
    const place = parseCoordinates(event.clipboardData?.getData('text') ?? '')
    if (!current || !place) return
    event.preventDefault()
    s.setGeolocation({ ...current, ...place })
  }

  return (
    <section class="sensors-section" aria-labelledby="sensors-location">
      <h2 id="sensors-location">Location</h2>
      <Show
        when={s.geolocationSupported}
        fallback={<p class="sensors-note">This page has no navigator.geolocation.</p>}
      >
        <label class="sensors-field">
          <span>Location</span>
          <select
            class="sensors-input"
            value={shown()}
            onChange={(event) => choose(event.currentTarget.value)}
          >
            <option value="none">No override</option>
            <optgroup label="Overrides">
              <For each={PLACES}>
                {(place, index) => <option value={String(index())}>{place.name}</option>}
              </For>
            </optgroup>
            <option value="other">Other…</option>
            <optgroup label="Error">
              <option value="unavailable">Location unavailable</option>
              <option value="denied">Permission denied</option>
            </optgroup>
          </select>
        </label>
        <Show when={position()}>
          {(value) => (
            <div class="sensors-coords">
              <For
                each={
                  [
                    ['latitude', 'Latitude', value().latitude],
                    ['longitude', 'Longitude', value().longitude],
                    ['accuracy', 'Accuracy (m)', value().accuracy],
                  ] as const
                }
              >
                {([key, label, number]) => (
                  <label class="sensors-coord">
                    <span>{label}</span>
                    <input
                      class="sensors-input"
                      type="number"
                      inputmode="decimal"
                      step="any"
                      value={number}
                      onPaste={key === 'accuracy' ? undefined : paste}
                      onChange={(event) => edit(key, event.currentTarget.value)}
                    />
                  </label>
                )}
              </For>
            </div>
          )}
        </Show>
        <Show when={position()}>
          <p class="sensors-note">
            Paste “latitude, longitude” from a map into latitude or longitude to fill in both.
          </p>
        </Show>
        <p class="sensors-note">
          getCurrentPosition and watchPosition get this value. Watches the page started before the
          plugin loaded keep the real location.
        </p>
      </Show>
    </section>
  )
}

function Motion(props: { sensors: Sensors; context: PluginContext }) {
  const s = props.sensors
  const [draft, setDraft] = createSignal<Orientation>(s.orientation() ?? ORIENTATIONS[0]!.value)
  const [permission, setPermission] = createSignal('')
  const shown = () => s.orientation() ?? draft()

  const request = (
    globalThis as unknown as { DeviceOrientationEvent?: { requestPermission?: Permission } }
  ).DeviceOrientationEvent?.requestPermission
  const requestMotion = (
    globalThis as unknown as { DeviceMotionEvent?: { requestPermission?: Permission } }
  ).DeviceMotionEvent?.requestPermission

  let stop: (() => void) | undefined
  const watch = (active: boolean) => {
    stop?.()
    stop = active ? s.watchReal() : undefined
  }
  watch(props.context.ui.isActive())
  onCleanup(props.context.ui.onVisibilityChange(watch))
  onCleanup(() => watch(false))

  const apply = (value: Orientation) => {
    setDraft(value)
    s.setOrientation(value)
  }

  const allow = async () => {
    try {
      const results = await Promise.all([
        request!.call(globalThis.DeviceOrientationEvent),
        requestMotion?.call(globalThis.DeviceMotionEvent),
      ])
      setPermission(results[0] === 'granted' ? 'Allowed.' : 'Denied. Allow it in Safari settings.')
    } catch (error) {
      setPermission((error as Error).message || 'Could not ask for permission.')
    }
  }

  const [custom, setCustom] = createSignal(false)
  const preset = () => {
    if (!s.orientation()) return 'off'
    if (custom()) return 'custom'
    const index = ORIENTATIONS.findIndex((item) => sameAngles(item.value, shown()))
    return index < 0 ? 'custom' : String(index)
  }

  return (
    <section class="sensors-section" aria-labelledby="sensors-orientation">
      <h2 id="sensors-orientation">Orientation</h2>
      <label class="sensors-field">
        <span>Orientation</span>
        <select
          class="sensors-input"
          value={preset()}
          onChange={(event) => {
            const value = event.currentTarget.value
            setCustom(value === 'custom')
            if (value === 'off') s.setOrientation()
            else apply(ORIENTATIONS[Number(value)]?.value ?? shown())
          }}
        >
          <option value="off">Off</option>
          <option value="custom">Custom orientation</option>
          <optgroup label="Presets">
            <For each={ORIENTATIONS}>
              {(item, index) => <option value={String(index())}>{item.name}</option>}
            </For>
          </optgroup>
        </select>
      </label>
      <For each={AXES}>
        {(axis) => (
          <div class="sensors-axis">
            <label class="sensors-axis-label" for={`sensors-${axis.key}`}>
              {axis.label}
            </label>
            <input
              id={`sensors-${axis.key}`}
              class="sensors-range"
              type="range"
              min={axis.min}
              max={axis.max}
              step="1"
              value={shown()[axis.key]}
              onInput={(event) =>
                apply({ ...shown(), [axis.key]: Number(event.currentTarget.value) })
              }
            />
            <input
              class="sensors-input sensors-degrees"
              type="number"
              inputmode="decimal"
              min={axis.min}
              max={axis.max}
              step="any"
              aria-label={`${axis.label} in degrees`}
              value={shown()[axis.key]}
              onChange={(event) => {
                const number = Number(event.currentTarget.value)
                if (Number.isFinite(number)) apply({ ...shown(), [axis.key]: number })
              }}
            />
          </div>
        )}
      </For>
      <label class="sensors-check">
        <input
          type="checkbox"
          checked={s.motion()}
          onChange={(event) => s.setMotion(event.currentTarget.checked)}
        />
        <span>Also fire devicemotion (gravity only)</span>
      </label>
      <p class="sensors-note" aria-live="polite">
        <Show
          when={s.real()}
          fallback={
            request
              ? 'iOS only sends sensor readings after you allow motion access.'
              : 'No readings from a real sensor yet.'
          }
        >
          {(real) =>
            `Device: α ${real().alpha.toFixed(1)}°, β ${real().beta.toFixed(1)}°, γ ${real().gamma.toFixed(1)}°`
          }
        </Show>
      </p>
      <Show when={request}>
        <div class="sensors-row">
          <button type="button" class="button sensors-button" onClick={allow}>
            Allow motion access
          </button>
          <span class="sensors-note" role="status">
            {permission()}
          </span>
        </div>
      </Show>
    </section>
  )
}

function Locale(props: { context: PluginContext }) {
  const { ui } = props.context
  const [now, setNow] = createSignal(new Date())
  let timer: ReturnType<typeof setInterval> | undefined

  const run = (visible: boolean) => {
    clearInterval(timer)
    timer = undefined
    if (!visible) return
    setNow(new Date())
    timer = setInterval(() => setNow(new Date()), CLOCK_MS)
  }
  run(ui.isActive())
  onCleanup(ui.onVisibilityChange(run))
  onCleanup(() => clearInterval(timer))

  const rows: Array<[string, JSX.Element]> = [
    ...localeInfo(),
    ['Local time', <>{now().toLocaleString()}</>],
  ]

  return (
    <section class="sensors-section" aria-labelledby="sensors-locale">
      <h2 id="sensors-locale">Time zone and locale</h2>
      <KeyValueList items={rows} />
    </section>
  )
}

/** The Sensors panel: location, orientation, time zone and locale. */
export function SensorsPanel(props: { sensors: Sensors; context: PluginContext }) {
  return (
    <div class="sensors" role="region" aria-label="Sensors" tabindex="0">
      <Location sensors={props.sensors} />
      <Motion sensors={props.sensors} context={props.context} />
      <Locale context={props.context} />
    </div>
  )
}
