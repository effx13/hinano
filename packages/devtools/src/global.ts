import type { NoahInstance, NoahOptions } from './core'
import { createNoah, getAgent, installEarlyHooks, version } from './core'
import { scriptBase } from './utils/loader'

export { definePlugin, registerPlugin } from '@noah/plugin-kit'
export { version }

const KEY = '__NOAH__'
const host = globalThis as unknown as Record<typeof KEY, NoahInstance | undefined>
const script = document.currentScript
const base = scriptBase(script)
const dataset = script instanceof HTMLScriptElement ? script.dataset : {}

if (!host[KEY]) {
  if (dataset.hooks !== 'false') installEarlyHooks()
  getAgent()
}

export function init(options: NoahOptions = {}): NoahInstance {
  const existing = host[KEY]
  if (existing) return existing
  return (host[KEY] = createNoah({
    pluginBaseUrl: base && `${base}plugins/`,
    ...options,
  }))
}

export function destroy(): void {
  host[KEY]?.destroy()
  host[KEY] = undefined
}

export function get(): NoahInstance | undefined {
  return host[KEY]
}

if (host[KEY]) host[KEY].show()
else if (dataset.auto !== 'false') {
  const instance = init({ defaultOpen: dataset.open === 'true' ? true : undefined })
  const preload = dataset.plugins
  if (preload) preload.split(',').forEach((name) => void instance.load(name.trim()))
}
