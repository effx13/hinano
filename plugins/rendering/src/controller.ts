import { createStorage } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import { emulateMedia, MEDIA_FEATURES, MEDIA_TYPES } from './media'
import type { MediaEmulation, MediaStats } from './media'
import { outlineElements } from './outline'
import { createSchemeOverride } from './scheme'
import { layoutShiftSupported, showLayoutShifts } from './shifts'
import { showTouches } from './touches'
import { emulateVision, VISIONS } from './vision'
import type { Vision } from './vision'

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
  vision: Accessor<Vision | undefined>
  setVision(value: unknown): void
  dispose(): void
}

function cleanMedia(value: unknown): MediaEmulation {
  const item = (value ?? {}) as Record<string, unknown>
  const result: Record<string, unknown> = {}
  const keep = (key: string, values: readonly string[]) => {
    if (values.includes(item[key] as string)) result[key] = item[key]
  }
  keep('mediaType', MEDIA_TYPES)
  for (const [key, feature] of Object.entries(MEDIA_FEATURES)) keep(key, feature.values)
  return result
}

const isVision = (value: unknown): value is Vision => VISIONS.some((item) => item.value === value)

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
  const [vision, setVisionSignal] = createSignal<Vision | undefined>()
  const scheme = createSchemeOverride(win, nonce)
  const emulator = emulateMedia(win, (value) => {
    setStats(value)
    scheme.set(media().colorScheme)
  })
  let stopVision: (() => void) | undefined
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
    scheme.set(clean.colorScheme)
  }

  const setVision = (value: unknown) => {
    const next = isVision(value) ? value : undefined
    storage.set('vision', next ?? null)
    setVisionSignal(next)
    stopVision?.()
    stopVision = next && emulateVision(win.document, next, nonce)
  }

  for (const feature of Object.keys(start) as Toggle[]) {
    if (storage.get<unknown>(feature, false) === true) toggle(feature, true)
  }
  const saved = cleanMedia(storage.get<unknown>('media', null))
  if (Object.keys(saved).length) setMedia(saved)
  const savedVision = storage.get<unknown>('vision', null)
  if (isVision(savedVision)) setVision(savedVision)

  return {
    enabled: (feature) => flags()[feature],
    toggle,
    shiftsSupported: layoutShiftSupported(win),
    shifts,
    media,
    setMedia,
    stats,
    vision,
    setVision,
    dispose() {
      for (const stop of Object.values(stops)) stop?.()
      emulator.dispose()
      scheme.set()
      stopVision?.()
    },
  }
}
