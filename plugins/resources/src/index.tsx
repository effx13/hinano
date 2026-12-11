import { definePlugin, lazy, mountLazy } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { resourcesDomains } from './agent'

const loadPanel = lazy(() => import('./lazy'))

/**
 * Creates the Resources panel, with tabs for `localStorage`, `sessionStorage`, cookies,
 * IndexedDB, Cache Storage, and storage usage with service workers. Storage entries and cookies
 * can be added, edited and deleted; IndexedDB stores and caches can be browsed, with previews of
 * cached responses, and cleared; service workers can be updated or unregistered; and **Clear
 * site data** clears everything at once except hinano's own settings.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * The plugin installs {@link resourcesDomains} in the page agent and has no `setup` work. Web
 * storage is live while the tab is open, including writes from the page and from other tabs.
 * The last selected tab is saved in the plugin storage under `tab` (`localStorage` key
 * `hinano:plugin:resources:tab`).
 *
 * @remarks
 * Cookies are read and written through `document.cookie`, so `HttpOnly` cookies are not visible.
 * Cookie attributes such as path and expiry are shown where the Cookie Store API reports them,
 * which is Chromium on secure pages; elsewhere they are unknown. Listing IndexedDB databases needs
 * `indexedDB.databases()`, which older Firefox versions lack. hinano's own `localStorage` keys
 * (prefixed `hinano:`) appear in the Local tab like any other key.
 *
 * @returns A new plugin instance with id `resources`. Create one per hinano instance.
 *
 * @example
 * import { init, resourcesPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [resourcesPlugin()] })
 */
export function resourcesPlugin(): HinanoPlugin {
  return definePlugin({
    id: 'resources',
    name: 'Resources',
    order: 40,
    agent: resourcesDomains,

    render: (container, context) =>
      mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
  })
}

export {
  cacheStorageDomain,
  domStorageDomain,
  indexedDbDomain,
  resourcesDomains,
  storageDomain,
} from './agent'

export default resourcesPlugin
