import { createHinano, loadScript } from '@hinano/core'
import type { HinanoInstance, HinanoOptions } from '@hinano/core'
import shared from 'virtual:hinano-shared'
import { defaultPlugins } from './preset'

export interface UiModule {
  version: string
  create(version: string, options: HinanoOptions): HinanoInstance
}

const host = globalThis as unknown as {
  __HINANO_SHARED__?: object
  __HINANO_UI__?: UiModule
  __HINANO_PANELS__?: Record<string, unknown>
}

let panelBase = ''
let nonce: string | undefined

// Built-in panels ship as separate files next to the lazy plugins and load on first use.
const loadPanel = (id: string) => {
  const loaded = host.__HINANO_PANELS__?.[id]
  if (loaded) return Promise.resolve(loaded)
  return loadScript(`${panelBase}${id}.panel.js`, {
    integrity: __HINANO_PANEL_INTEGRITY__[id],
    nonce,
  }).then(() => {
    const panel = host.__HINANO_PANELS__?.[id]
    if (!panel) throw new Error(`${id}.panel.js did not register`)
    return panel
  })
}

const ui: UiModule = {
  version: __HINANO_VERSION__,
  create(version, options) {
    panelBase = options.pluginBaseUrl ?? ''
    nonce = options.nonce
    return createHinano(version, {
      manifests: __HINANO_BUILTIN_PLUGINS__,
      ...options,
      plugins: defaultPlugins().concat(options.plugins ?? []),
    })
  },
}

host.__HINANO_SHARED__ = Object.assign(host.__HINANO_SHARED__ ?? {}, shared, { loadPanel })
host.__HINANO_UI__ = ui
