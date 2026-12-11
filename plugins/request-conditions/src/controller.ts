import type { PluginStorage } from '@hinano/plugin-kit'
import { createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import { decide } from './decide'
import type { Engine, Win } from './engine'
import { patchFetch } from './fetch'
import { createRequestLog } from './log'
import { overrideNavigator } from './navigator'
import { createPacer } from './pace'
import type { Pacer } from './pace'
import {
  activeConditions,
  affectsRequests,
  cleanSettings,
  presetThrottle,
  throttleOf,
} from './settings'
import type { ConditionRule, ConditionSettings, PresetId } from './settings'
import { patchXhr } from './xhr'

/** Page-side state of the Request conditions plugin, shared by `setup` and the panel. */
export interface Conditions {
  settings: Accessor<ConditionSettings>
  /** How many requests each rule has applied to, by rule id. */
  hits: Accessor<Record<string, number>>
  update(change: Partial<ConditionSettings>): void
  /** Adds the rule, or replaces the one with the same id. */
  saveRule(rule: ConditionRule): void
  removeRule(id: string): void
  /** Moves the rule up (`-1`) or down (`1`). */
  moveRule(id: string, by: number): void
  dispose(): void
}

/**
 * Applies the saved conditions to `win` and returns the controller that changes them.
 * `onActive` is called with the names of the conditions in effect, now and on every change.
 */
export function createConditions(
  win: Win,
  storage: PluginStorage,
  onActive?: (names: string[]) => void,
): Conditions {
  let current = cleanSettings(storage.get<unknown>('settings', null))
  const [settings, setSettings] = createSignal(current)
  const [hits, setHits] = createSignal<Record<string, number>>({})
  const navigator = overrideNavigator(win)
  let active = false
  const pacer = createPacer(() => (active ? throttleOf(current).download : 0))
  const pacers = new Map<PresetId, Pacer>()

  const engine: Engine = {
    active: () => active,
    plan(request) {
      const plan = decide(current, request)
      const id = plan?.rule?.id
      if (id) setHits((last) => ({ ...last, [id]: (last[id] ?? 0) + 1 }))
      return plan
    },
    pacer({ preset }) {
      if (!preset) return pacer
      if (!pacers.has(preset)) {
        pacers.set(
          preset,
          createPacer(() => (active ? presetThrottle(preset).download : 0)),
        )
      }
      return pacers.get(preset)!
    },
    log: createRequestLog(),
  }

  const apply = () => {
    const { enabled, preset, reportOffline, userAgent } = current
    active = affectsRequests(current)
    navigator.setUserAgent(enabled ? userAgent : '')
    navigator.setOffline(enabled && preset === 'offline' && reportOffline)
    onActive?.(enabled ? activeConditions(current) : [])
  }

  const update = (change: Partial<ConditionSettings>) => {
    current = cleanSettings({ ...current, ...change })
    storage.set('settings', current)
    setSettings(current)
    apply()
  }

  const unpatch = [patchFetch(win, engine), patchXhr(win, engine)]
  apply()

  return {
    settings,
    hits,
    update,
    saveRule(rule) {
      const exists = current.rules.some((item) => item.id === rule.id)
      update({
        rules: exists
          ? current.rules.map((item) => (item.id === rule.id ? rule : item))
          : current.rules.concat(rule),
      })
    },
    removeRule: (id) => update({ rules: current.rules.filter((rule) => rule.id !== id) }),
    moveRule(id, by) {
      const rules = current.rules.slice()
      const from = rules.findIndex((rule) => rule.id === id)
      const to = from + by
      if (from < 0 || to < 0 || to >= rules.length) return
      rules.splice(to, 0, ...rules.splice(from, 1))
      update({ rules })
    },
    dispose() {
      active = false
      unpatch.splice(0).forEach((stop) => stop())
      navigator.dispose()
    },
  }
}
