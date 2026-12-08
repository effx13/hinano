import type { PluginManifest } from '@hinano/plugin-kit'

declare global {
  const __HINANO_VERSION__: string
  const __HINANO_BUILTIN_PLUGINS__: PluginManifest[]
  const __HINANO_UI_INTEGRITY__: string
  const __HINANO_PANEL_INTEGRITY__: Record<string, string>
}
