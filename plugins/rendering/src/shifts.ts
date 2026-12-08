import { createLayer } from './layer'
import { isOwnShift, isOwnSource } from './own'

interface LayoutShift extends PerformanceEntry {
  value: number
  hadRecentInput: boolean
  sources?: ReadonlyArray<{ node?: Node | null; currentRect: DOMRectReadOnly }>
}

const FLASH = 600

/**
 * Whether the browser reports `layout-shift` performance entries. Chromium does; Safari and
 * Firefox do not.
 *
 * @param win - Page window.
 */
export function layoutShiftSupported(win: Window): boolean {
  const Observer = (win as Window & typeof globalThis).PerformanceObserver
  return !!Observer?.supportedEntryTypes?.includes('layout-shift')
}

/**
 * Briefly highlights the regions of the page that moved in each layout shift. Regions of
 * hinano's own UI are not highlighted, and shifts that moved nothing else are not reported.
 *
 * @param win - Page window.
 * @param onShift - Called with the score of each shift of the page.
 * @returns A function that stops observing and removes the highlights.
 */
export function showLayoutShifts(win: Window, onShift: (value: number) => void): () => void {
  if (!layoutShiftSupported(win)) return () => undefined
  const layer = createLayer(win.document)
  const timers = new Set<ReturnType<typeof setTimeout>>()

  const flash = (rect: DOMRectReadOnly) => {
    if (!rect.width || !rect.height) return
    const box = layer.add({
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      transform: `translate(${rect.left}px, ${rect.top}px)`,
      background: 'rgba(68, 138, 255, 0.35)',
      outline: '1px solid rgba(68, 138, 255, 0.9)',
    })
    const timer = setTimeout(() => {
      timers.delete(timer)
      box.remove()
    }, FLASH)
    timers.add(timer)
  }

  const observer = new (win as Window & typeof globalThis).PerformanceObserver((list) => {
    for (const entry of list.getEntries() as LayoutShift[]) {
      if (isOwnShift(entry, win.document)) continue
      for (const source of entry.sources ?? []) {
        if (!isOwnSource(source, win.document)) flash(source.currentRect)
      }
      onShift(entry.value)
    }
  })
  observer.observe({ type: 'layout-shift' })

  return () => {
    observer.disconnect()
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    layer.dispose()
  }
}
