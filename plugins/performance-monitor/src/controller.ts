import type { PluginContext } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import type { MetricId } from './metrics'
import { METRICS } from './metrics'
import type { Monitor } from './monitor'
import { createMonitor } from './monitor'
import type { Corner } from './overlay'
import { CORNERS, createOverlay } from './overlay'

// With reduced motion, graphs are redrawn once per this many samples.
const REDUCED_EVERY = 5

/** State of the plugin, shared by `setup` and the panel. */
export interface Controller {
  monitor: Monitor
  /** Changes whenever the graphs should be drawn again. */
  version: Accessor<number>
  shown(id: MetricId): boolean
  setShown(id: MetricId, shown: boolean): void
  overlay: Accessor<boolean>
  setOverlay(on: boolean): void
  corner: Accessor<Corner>
  setCorner(corner: Corner): void
  clear(): void
  dispose(): void
}

/**
 * Starts the monitor whenever its graphs can be seen: the panel is open, or the overlay is
 * on and hinano is closed, and the page itself is visible.
 */
export function createController(
  win: Window & typeof globalThis,
  context: Pick<PluginContext, 'events' | 'storage' | 'ui'>,
): Controller {
  const { events, storage, ui } = context
  const doc = win.document
  const savedCorner = storage.get<unknown>('corner', null)
  const savedShown = storage.get<Record<string, unknown> | null>('shown', null)
  const [version, setVersion] = createSignal(0)
  const [overlayOn, setOverlayOn] = createSignal(storage.get<unknown>('overlay', false) === true)
  const [corner, setCorner] = createSignal<Corner>(
    CORNERS.find(({ value }) => value === savedCorner)?.value ?? 'top-left',
  )
  const [shown, setShown] = createSignal(
    Object.fromEntries(
      METRICS.map((metric) => {
        const saved = savedShown?.[metric.id]
        return [metric.id, typeof saved === 'boolean' ? saved : metric.shown]
      }),
    ) as Record<MetricId, boolean>,
  )
  const overlay = createOverlay(doc)
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)')
  let skipped = 0

  const redraw = () => {
    skipped = 0
    setVersion((value) => value + 1)
    overlay.draw(monitor)
  }
  const monitor = createMonitor(win, () => {
    if (!reducedMotion?.matches || ++skipped >= REDUCED_EVERY || version() === 0) redraw()
  })

  const update = () => {
    const floating = overlayOn() && !ui.isOpen()
    if (floating) {
      overlay.show(corner())
      overlay.draw(monitor)
    } else overlay.hide()
    if (doc.visibilityState !== 'hidden' && (ui.isActive() || floating)) monitor.start()
    else monitor.stop()
  }
  const stops = [
    events.on('core.open', update),
    events.on('core.close', update),
    ui.onVisibilityChange(update),
  ]
  doc.addEventListener('visibilitychange', update)
  update()

  return {
    monitor,
    version,
    shown: (id) => shown()[id],
    setShown(id, value) {
      setShown((last) => ({ ...last, [id]: value }))
      storage.set('shown', shown())
    },
    overlay: overlayOn,
    setOverlay(on) {
      setOverlayOn(on)
      storage.set('overlay', on)
      update()
    },
    corner,
    setCorner(value) {
      setCorner(value)
      storage.set('corner', value)
      update()
    },
    clear() {
      monitor.clear()
      redraw()
    },
    dispose() {
      for (const stop of stops) stop()
      doc.removeEventListener('visibilitychange', update)
      monitor.stop()
      overlay.hide()
    },
  }
}
