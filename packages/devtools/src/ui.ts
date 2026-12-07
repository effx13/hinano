import { createNoah } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import { defaultPlugins } from './preset'

export interface UiModule {
  version: string
  create(version: string, options: NoahOptions): NoahInstance
}

const ui: UiModule = {
  version: __NOAH_VERSION__,
  create(version, options) {
    return createNoah(version, {
      manifests: __NOAH_BUILTIN_PLUGINS__,
      ...options,
      plugins: defaultPlugins().concat(options.plugins ?? []),
    })
  },
}

;(globalThis as unknown as Record<string, unknown>).__NOAH_UI__ = ui
