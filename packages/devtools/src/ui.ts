import { createNoah, loadScript } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import shared from 'virtual:noah-shared'
import { defaultPlugins } from './preset'

export interface UiModule {
  version: string
  create(version: string, options: NoahOptions): NoahInstance
}

const host = globalThis as unknown as {
  __NOAH_SHARED__?: object
  __NOAH_UI__?: UiModule
  __NOAH_PANELS__?: Record<string, unknown>
}

let panelBase = ''
let nonce: string | undefined

// Built-in panels ship as separate files next to the lazy plugins and load on first use.
const loadPanel = (id: string) => {
  const loaded = host.__NOAH_PANELS__?.[id]
  if (loaded) return Promise.resolve(loaded)
  return loadScript(`${panelBase}${id}.panel.js`, {
    integrity: __NOAH_PANEL_INTEGRITY__[id],
    nonce,
  }).then(() => {
    const panel = host.__NOAH_PANELS__?.[id]
    if (!panel) throw new Error(`${id}.panel.js did not register`)
    return panel
  })
}

const ui: UiModule = {
  version: __NOAH_VERSION__,
  create(version, options) {
    panelBase = options.pluginBaseUrl ?? ''
    nonce = options.nonce
    return createNoah(version, {
      manifests: __NOAH_BUILTIN_PLUGINS__,
      ...options,
      plugins: defaultPlugins().concat(options.plugins ?? []),
    })
  },
}

host.__NOAH_SHARED__ = Object.assign(host.__NOAH_SHARED__ ?? {}, shared, { loadPanel })
host.__NOAH_UI__ = ui
