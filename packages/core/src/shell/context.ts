import type { NoahPlugin, PluginContext, PluginManifest, Theme } from '@noah/plugin-kit'
import { createContext, useContext } from 'solid-js'
import type { Accessor } from 'solid-js'
import type { SetStoreFunction } from 'solid-js/store'
import type { Settings } from './utils/storage'

export interface Viewport {
  width: number
  height: number
  left: number
  top: number
  scale: number
}

export interface LoadOptions {
  type?: 'script' | 'module'
}

export interface DevtoolsContextValue {
  readonly version: string
  readonly builtins: readonly PluginManifest[]
  readonly settings: Settings
  readonly setSettings: SetStoreFunction<Settings>
  readonly plugins: Accessor<NoahPlugin[]>
  readonly theme: Accessor<Theme>
  readonly viewport: Accessor<Viewport>
  readonly pluginContext: PluginContext
  detectedHooks(): string[]
  attach(root: ShadowRoot): void
  show(pluginId?: string): void
  hide(): void
  load(nameOrUrl: string, options?: LoadOptions): Promise<void>
  remove(pluginId: string): void
}

export const DevtoolsContext = createContext<DevtoolsContextValue>()

export function useDevtools(): DevtoolsContextValue {
  const context = useContext(DevtoolsContext)
  if (!context) throw new Error('noah: missing DevtoolsContext')
  return context
}
