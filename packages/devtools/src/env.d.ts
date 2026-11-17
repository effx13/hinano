import type { PluginManifest } from '@noah/plugin-kit'

declare global {
  const __NOAH_VERSION__: string
  const __NOAH_BUILTIN_PLUGINS__: PluginManifest[]
}
