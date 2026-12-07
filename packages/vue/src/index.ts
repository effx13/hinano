import { defineComponent } from 'vue'
import type { App } from 'vue'
import { NoahDevtools as Devtools, NoahPlugin as Plugin } from './devtools'

import type { NoahVueOptions } from './devtools'

export type { NoahVueOptions } from './devtools'

/**
 * Adds noah to a Vue 3 app. Place it once, for example in `App.vue`. It renders nothing;
 * the devtools attach their own element to `document.body`.
 *
 * Outside development (`process.env.NODE_ENV !== 'development'`) this is an empty component
 * and the bundler drops every noah module from the build. Import from `@noah/vue/production`
 * to ship noah on purpose, for example in a staging build.
 *
 * Props: `defaultOpen`, `theme`, `plugins` and `nonce`, read once when the first instance
 * mounts.
 *
 * @example
 * ```vue
 * <script setup lang="ts">
 * import { NoahDevtools } from '@noah/vue'
 * </script>
 *
 * <template>
 *   <RouterView />
 *   <NoahDevtools theme="dark" />
 * </template>
 * ```
 */
export const NoahDevtools: typeof Devtools =
  process.env.NODE_ENV !== 'development'
    ? /*#__PURE__*/ (defineComponent({
        name: 'NoahDevtools',
        render: () => null,
      }) as unknown as typeof Devtools)
    : Devtools

/**
 * App plugin form of {@link NoahDevtools}: starts noah when installed and stops it when the
 * app unmounts. Does nothing during SSR and outside development.
 *
 * @example
 * ```ts
 * import { createApp } from 'vue'
 * import { NoahPlugin } from '@noah/vue'
 *
 * createApp(App).use(NoahPlugin, { defaultOpen: true }).mount('#app')
 * ```
 */
export const NoahPlugin: { install(app: App, options?: NoahVueOptions): void } =
  process.env.NODE_ENV !== 'development' ? { install() {} } : Plugin
