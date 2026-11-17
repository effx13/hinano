import { createNoah } from './core'
import type { NoahInstance, NoahOptions } from './core'

export { createNoah, getAgent, version } from './core'
export type { NoahInstance, NoahOptions } from './core'
export type { LoadOptions } from './context'
export type { ThemeSetting } from './utils/storage'
export { definePlugin, registerPlugin } from '@noah/plugin-kit'
export type { NoahPlugin, PluginCleanup, PluginContext, Theme } from '@noah/plugin-kit'

let instance: NoahInstance | undefined

export function init(options?: NoahOptions): NoahInstance {
  return instance || (instance = createNoah(options))
}

export function destroy(): void {
  instance?.destroy()
  instance = undefined
}

export function get(): NoahInstance | undefined {
  return instance
}
