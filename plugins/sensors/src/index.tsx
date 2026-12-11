import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createSensors } from './controller'
import type { Sensors } from './controller'
import { SensorsPanel } from './panel'
import css from './styles.css?inline'

let sensors: Sensors | undefined

/**
 * Sensors panel, like Chrome's: overrides the location and device orientation the page
 * sees, and shows the time zone and locale.
 *
 * - Location: a preset city, custom coordinates (typed, or pasted as
 *   `latitude, longitude`) and accuracy, or a "Location unavailable" or
 *   "Permission denied" error. `navigator.geolocation.getCurrentPosition` and
 *   `watchPosition` answer with it, and active watches are told when it changes.
 * - Orientation: alpha, beta and gamma, or a preset such as "Landscape left". The page gets
 *   synthetic `deviceorientation` events (and `deviceorientationabsolute` where it exists)
 *   when the values change and twice a second, optionally with a matching `devicemotion`
 *   at rest, while real sensor events are held back. The panel shows real readings too.
 *
 * Overrides are saved in `localStorage` under `hinano:sensors:` and applied again as soon as
 * the plugin loads. Turning the location override off lets real positions through again,
 * and watches keep the ids the page holds. Removing the plugin restores the original methods.
 *
 * @remarks
 * iOS Safari only delivers real orientation and motion events after
 * `DeviceOrientationEvent.requestPermission()`, which needs a tap and HTTPS; the panel has a
 * button for it. Synthetic events reach the page without it. Watches and listeners the page
 * attached in capture phase on `window` before the plugin loaded may still see real events.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { sensorsPlugin } from '@hinano/devtools/sensors'
 *
 * init({ plugins: [sensorsPlugin] })
 */
export const sensorsPlugin = definePlugin({
  id: 'sensors',
  name: 'Sensors',
  setup() {
    const created = createSensors(window)
    sensors = created
    return () => {
      created.dispose()
      if (sensors === created) sensors = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <SensorsPanel sensors={sensors!} context={context} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export {
  createPosition,
  createPositionError,
  overrideGeolocation,
  parseCoordinates,
  parseOverride,
  PLACES,
} from './geolocation'
export type { GeoOverride, GeolocationOverride, Place } from './geolocation'
export { dispatchOrientation, gravity, normalize, ORIENTATIONS } from './orientation'
export type { Orientation } from './orientation'

export default sensorsPlugin
