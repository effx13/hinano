import { createNoah } from '@noah/core'
import type { NoahInstance, NoahOptions } from '@noah/core'
import shared from 'virtual:noah-shared'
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

const host = globalThis as unknown as { __NOAH_SHARED__?: object; __NOAH_UI__?: UiModule }
host.__NOAH_SHARED__ = Object.assign(host.__NOAH_SHARED__ ?? {}, shared)
host.__NOAH_UI__ = ui
