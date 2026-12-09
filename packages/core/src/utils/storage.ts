import type { ThemeSetting } from '@hinano/plugin-kit'

export interface Settings {
  open: boolean
  height: number
  scale: number
  activeId: string
  // The theme picked in Settings; unset until the user picks one.
  themeChoice?: ThemeSetting
  launcher: { x: number; y: number } | null
  autoload: string[]
  disabledHooks: string[]
}

const KEY = 'hinano:settings'

export const defaultSettings: Settings = {
  open: false,
  height: 0,
  scale: 1,
  activeId: 'console',
  launcher: null,
  autoload: [],
  disabledHooks: [],
}

// A copy without a prototype, so reading a missing key never falls through to Object.prototype.
const bare = (value: unknown): Record<string, unknown> => Object.assign(Object.create(null), value)

const finite = (value: unknown): value is number => Number.isFinite(value)

/**
 * Keeps a UI scale within the range that stays usable.
 *
 * @param value - The requested scale, where 1 is the default size.
 * @returns The scale, between 0.5 and 2.
 */
export const clampScale = (value: number): number => Math.min(2, Math.max(0.5, value))

/**
 * Whether a value is one of the theme settings.
 *
 * @param value - Anything, for example a value read from storage or an option.
 * @returns `true` for `light`, `dark` and `system`.
 */
export function isThemeSetting(value: unknown): value is ThemeSetting {
  return value === 'light' || value === 'dark' || value === 'system'
}

/**
 * Returns the strings of a stored list. Anything that is not an array gives an empty list,
 * and entries that are not strings are dropped.
 *
 * @param value - A value read from storage.
 * @returns A new array of strings.
 */
export function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

/**
 * Reads the saved settings. Storage can be edited by the page and by other scripts on the
 * origin, so every field is type-checked and replaced with its default when it does not fit.
 *
 * @returns The settings. Never throws; unreadable or corrupt storage gives the defaults.
 */
export function loadSettings(): Settings {
  const settings: Settings = { ...defaultSettings, autoload: [], disabledHooks: [] }
  try {
    const saved = bare(JSON.parse(localStorage.getItem(KEY)!))
    const launcher = bare(saved.launcher)

    if (typeof saved.open === 'boolean') settings.open = saved.open
    if (finite(saved.height)) settings.height = saved.height
    if (finite(saved.scale)) settings.scale = clampScale(saved.scale)
    if (typeof saved.activeId === 'string') settings.activeId = saved.activeId
    if (isThemeSetting(saved.themeChoice)) settings.themeChoice = saved.themeChoice
    if (finite(launcher.x) && finite(launcher.y))
      settings.launcher = { x: launcher.x, y: launcher.y }
    settings.autoload = stringList(saved.autoload)
    settings.disabledHooks = stringList(saved.disabledHooks)
  } catch {}
  return settings
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {}
}
