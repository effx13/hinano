import { drawGraph, prepareCanvas } from './graph'
import { latest, NONE, range } from './metrics'
import type { Monitor } from './monitor'

/** A corner of the page. */
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Corners the overlay can sit in, with their labels. */
export const CORNERS: ReadonlyArray<{ value: Corner; label: string }> = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
]

const WIDTH = 140
const HEIGHT = 48
const ROW = 18
const GRAPH = 78
const SAMPLES = 60

/** The small graph above the page. */
export interface Overlay {
  /** Shows the overlay in a corner, or moves it there. */
  show(corner: Corner): void
  /** Draws the latest samples. Does nothing while hidden. */
  draw(monitor: Monitor): void
  /** Removes the overlay from the page. */
  hide(): void
}

/**
 * Creates the overlay: frame rate and main-thread time in a click-through `<hinano-overlay>`
 * with its own shadow root. It is added to the page only while shown, and styled through
 * the CSSOM, so neither page styles nor a strict CSP reach it.
 *
 * @param doc - Page document.
 * @returns The overlay.
 */
export function createOverlay(doc: Document): Overlay {
  const host = doc.createElement('hinano-overlay')
  host.setAttribute('aria-hidden', 'true')
  const canvas = doc.createElement('canvas')
  host.attachShadow({ mode: 'open' }).append(canvas)
  Object.assign(canvas.style, { display: 'block', width: `${WIDTH}px`, height: `${HEIGHT}px` })
  let shown = false

  return {
    show(corner) {
      shown = true
      const [vertical, horizontal] = corner.split('-') as [string, string]
      // Important inline declarations win over any page stylesheet, even `!important` ones.
      host.style.cssText = [
        'all:initial',
        'display:block',
        'position:fixed',
        `${vertical}:calc(8px + env(safe-area-inset-${vertical}, 0px))`,
        `${horizontal}:calc(8px + env(safe-area-inset-${horizontal}, 0px))`,
        'pointer-events:none',
        'z-index:2147483647',
      ]
        .map((rule) => `${rule}!important`)
        .join(';')
      if (!host.isConnected) doc.documentElement.append(host)
    },
    draw(monitor) {
      if (!shown) return
      if (!host.isConnected) doc.documentElement.append(host)
      const draw = prepareCanvas(canvas, WIDTH, HEIGHT)
      if (!draw) return
      draw.fillStyle = 'rgba(24, 25, 28, 0.95)'
      draw.beginPath()
      if (draw.roundRect) draw.roundRect(0, 0, WIDTH, HEIGHT, 6)
      else draw.rect(0, 0, WIDTH, HEIGHT)
      draw.fill()
      draw.font = '11px ui-monospace, Menlo, Consolas, monospace'
      draw.textBaseline = 'middle'
      const { fps, busy } = monitor.history
      const row = (
        y: number,
        text: string,
        color: string,
        values: readonly number[],
        max: number,
      ) => {
        draw.fillStyle = color
        draw.fillText(text, 8, y + ROW / 2)
        drawGraph(draw, values, {
          x: GRAPH,
          y: y + 1,
          width: WIDTH - GRAPH - 8,
          height: ROW - 2,
          max,
          capacity: SAMPLES,
          color,
        })
      }
      const rate = latest(fps)
      const load = latest(busy)
      const top = Math.max(60, range(fps.slice(-SAMPLES))?.max ?? 0)
      row(5, `FPS  ${rate === undefined ? NONE : Math.round(rate)}`, '#8ab4f8', fps, top)
      const mark = monitor.estimated ? '~' : ''
      const percent = load === undefined ? NONE : `${mark}${Math.round(load)}%`
      row(25, `Busy ${percent}`, '#fdd663', busy, 100)
    },
    hide() {
      shown = false
      host.remove()
    },
  }
}
