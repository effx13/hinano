import type { ThemeSetting } from '@hinano/plugin-kit'

export interface Settings {
  open: boolean
  height: number
  activeId: string
  theme: ThemeSetting
  launcher: { x: number; y: number } | null
  autoload: string[]
  disabledHooks: string[]
}

const KEY = 'hinano:settings'

export const defaultSettings: Settings = {
  open: false,
  height: 0,
  activeId: 'console',
  theme: 'system',
  launcher: null,
  autoload: [],
  disabledHooks: [],
}

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { ...defaultSettings }
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {}
}
