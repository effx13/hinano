import { defineComponent } from 'vue'
import type { App } from 'vue'
import { HinanoDevtools as Devtools, HinanoPlugin as Plugin } from './devtools'

import type { HinanoVueOptions } from './devtools'

export type { HinanoVueOptions } from './devtools'

/**
 * Adds hinano to a Vue 3 app. Place it once, for example in `App.vue`. It renders nothing;
 * the devtools attach their own element to `<html>`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every hinano module from the build. Import from `@hinano/vue/production`
 * to ship hinano on purpose, for example in a staging build.
 *
 * Props: every option of `init` from `@hinano/devtools` except `agent` (`defaultOpen`,
 * `theme`, `plugins`, `nonce`, `container`, `hooks`, `defaults`, `manifests` and
 * `pluginBaseUrl`), read once when the first instance mounts.
 *
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { HinanoDevtools } from '@hinano/vue'
 * </script>
 *
 * <template>
 *   <RouterView />
 *   <HinanoDevtools theme="dark" />
 * </template>
 * ```
 */
export const HinanoDevtools: typeof Devtools =
  process.env.NODE_ENV !== 'development'
    ? /*#__PURE__*/ (defineComponent({
        name: 'HinanoDevtools',
        render: () => null,
      }) as unknown as typeof Devtools)
    : Devtools

/**
 * App plugin form of {@link HinanoDevtools}: starts hinano when installed and stops it when the
 * app unmounts. Does nothing during SSR and outside development.
 *
 * @example
 * ```ts
 * import { createApp } from 'vue'
 * import { HinanoPlugin } from '@hinano/vue'
 *
 * createApp(App).use(HinanoPlugin, { defaultOpen: true }).mount('#app')
 * ```
 */
export const HinanoPlugin: { install(app: App, options?: HinanoVueOptions): void } =
  process.env.NODE_ENV !== 'development' ? { install() {} } : Plugin
