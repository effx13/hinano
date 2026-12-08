import { createStorage } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import { emulateMedia } from './media'
import type { MediaEmulation, MediaStats } from './media'
import { outlineElements } from './outline'
import { layoutShiftSupported, showLayoutShifts } from './shifts'
import { showTouches } from './touches'

/** A feature that can be switched on and off. */
export type Toggle = 'touches' | 'shifts' | 'outline'

/** Page-side state of the Rendering plugin, shared by `setup` and the panel. */
export interface Rendering {
  enabled(feature: Toggle): boolean
  toggle(feature: Toggle, on: boolean): void
  shiftsSupported: boolean
  shifts: Accessor<{ count: number; score: number }>
  media: Accessor<MediaEmulation>
  setMedia(value: MediaEmulation): void
  stats: Accessor<MediaStats>
  dispose(): void
}

const COLOR = new Set(['light', 'dark'])
const MOTION = new Set(['reduce', 'no-preference'])

function cleanMedia(value: unknown): MediaEmulation {
  const item = (value ?? {}) as Record<string, unknown>
  const result: MediaEmulation = {}
  if (COLOR.has(item.colorScheme as string)) {
    result.colorScheme = item.colorScheme as MediaEmulation['colorScheme']
  }
  if (MOTION.has(item.reducedMotion as string)) {
    result.reducedMotion = item.reducedMotion as MediaEmulation['reducedMotion']
  }
  return result
}

/** Applies the saved settings to `win` and returns the controller that changes them. */
export function createRendering(win: Window & typeof globalThis, nonce?: string): Rendering {
  const storage = createStorage('rendering')
  const [flags, setFlags] = createSignal<Record<Toggle, boolean>>({
    touches: false,
    shifts: false,
    outline: false,
  })
  const [shifts, setShifts] = createSignal({ count: 0, score: 0 })
  const [media, setMediaSignal] = createSignal<MediaEmulation>({})
  const [stats, setStats] = createSignal<MediaStats>({ rules: 0, sheets: 0, blocked: 0 })
  const emulator = emulateMedia(win, setStats)
  const stops: Partial<Record<Toggle, () => void>> = {}

  const start: Record<Toggle, () => () => void> = {
    touches: () => showTouches(win),
    shifts: () =>
      showLayoutShifts(win, (value) =>
        setShifts((last) => ({ count: last.count + 1, score: last.score + value })),
      ),
    outline: () => outlineElements(win.document, nonce),
  }

  const toggle = (feature: Toggle, on: boolean) => {
    storage.set(feature, on)
    setFlags((last) => ({ ...last, [feature]: on }))
    stops[feature]?.()
    stops[feature] = on ? start[feature]() : undefined
  }

  const setMedia = (value: MediaEmulation) => {
    const clean = cleanMedia(value)
    storage.set('media', clean)
    setMediaSignal(clean)
    setStats(emulator.set(clean))
  }

  for (const feature of Object.keys(start) as Toggle[]) {
    if (storage.get<unknown>(feature, false) === true) toggle(feature, true)
  }
  const saved = cleanMedia(storage.get<unknown>('media', null))
  if (saved.colorScheme || saved.reducedMotion) setMedia(saved)

  return {
    enabled: (feature) => flags()[feature],
    toggle,
    shiftsSupported: layoutShiftSupported(win),
    shifts,
    media,
    setMedia,
    stats,
    dispose() {
      for (const stop of Object.values(stops)) stop?.()
      emulator.dispose()
    },
  }
}
