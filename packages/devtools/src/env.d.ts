import type { PluginManifest } from '@noah/plugin-kit'

declare global {
  const __NOAH_VERSION__: string
  const __NOAH_BUILTIN_PLUGINS__: PluginManifest[]
  const __NOAH_UI_INTEGRITY__: string
  const __NOAH_PANEL_INTEGRITY__: Record<string, string>
}
