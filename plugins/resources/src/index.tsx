import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin, PluginContext } from '@noah/plugin-kit'
import { Tabs } from '@noah/ui/layout'
import { SessionContext } from '@noah/ui/remote-object'
import { createSignal, Match, onCleanup, Switch } from 'solid-js'
import { render } from 'solid-js/web'
import { resourcesDomains } from './agent'
import css from './styles.css?inline'
import { CacheStorageView } from './ui/cache-storage'
import { CookiesView } from './ui/cookies'
import { IndexedDbView } from './ui/indexed-db'
import { createWebStorage, WebStorageView } from './ui/web-storage'
import { WorkersView } from './ui/workers'

const TABS = [
  { id: 'local', label: 'Local' },
  { id: 'session', label: 'Session' },
  { id: 'cookies', label: 'Cookies' },
  { id: 'indexeddb', label: 'IndexedDB' },
  { id: 'cache', label: 'Cache' },
  { id: 'workers', label: 'Workers' },
] as const

type TabId = (typeof TABS)[number]['id']

function ResourcesPanel(props: { context: PluginContext }) {
  const { session, storage, ui } = props.context
  const [tab, setTab] = createSignal<TabId>(storage.get<TabId>('tab', 'local'))
  const [active, setActive] = createSignal(ui.isActive())
  const local = createWebStorage(session, true)
  const sessionStorage = createWebStorage(session, false)

  const refresh = () => {
    local.load()
    sessionStorage.load()
  }

  session.send('DOMStorage.enable', {}).then(refresh, refresh)
  const offVisibility = ui.onVisibilityChange((visible) => {
    setActive(visible)
    if (visible) refresh()
  })

  onCleanup(() => {
    offVisibility()
    session.send('DOMStorage.disable', {}).catch(() => undefined)
  })

  const select = (id: string) => {
    setTab(id as TabId)
    storage.set('tab', id)
  }

  return (
    <SessionContext.Provider value={session}>
      <div class="rs">
        <Tabs tabs={TABS} active={tab()} onChange={select} />
        <div class="rs-content">
          <Switch>
            <Match when={tab() === 'local'}>
              <WebStorageView session={session} model={local} isLocalStorage />
            </Match>
            <Match when={tab() === 'session'}>
              <WebStorageView session={session} model={sessionStorage} isLocalStorage={false} />
            </Match>
            <Match when={tab() === 'cookies'}>
              <CookiesView session={session} active={active} />
            </Match>
            <Match when={tab() === 'indexeddb'}>
              <IndexedDbView session={session} />
            </Match>
            <Match when={tab() === 'cache'}>
              <CacheStorageView session={session} />
            </Match>
            <Match when={tab() === 'workers'}>
              <WorkersView session={session} />
            </Match>
          </Switch>
        </div>
      </div>
    </SessionContext.Provider>
  )
}

/**
 * Creates the Resources panel, with tabs for `localStorage`, `sessionStorage`, cookies,
 * IndexedDB, Cache Storage and service workers. Storage entries and cookies can be added,
 * edited and deleted; IndexedDB stores, caches and service worker registrations can be browsed,
 * cleared or removed.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing noah with `createNoah`.
 *
 * The plugin installs {@link resourcesDomains} in the page agent and has no `setup` work. Web
 * storage is live while the tab is open, including writes from the page and from other tabs.
 * The last selected tab is saved in the plugin storage under `tab` (`localStorage` key
 * `noah:plugin:resources:tab`).
 *
 * @remarks
 * Cookies are read and written through `document.cookie`, so `HttpOnly` cookies are not visible
 * and cookie attributes such as expiry are not shown. Listing IndexedDB databases needs
 * `indexedDB.databases()`, which older Firefox versions lack. noah's own `localStorage` keys
 * (prefixed `noah:`) appear in the Local tab like any other key.
 *
 * @returns A new plugin instance with id `resources`. Create one per noah instance.
 *
 * @example
 * import { init, resourcesPlugin } from '@noah/devtools'
 *
 * init({ defaults: false, plugins: [resourcesPlugin()] })
 */
export function resourcesPlugin(): NoahPlugin {
  return definePlugin({
    id: 'resources',
    name: 'Resources',
    order: 40,
    agent: resourcesDomains,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <ResourcesPanel context={context} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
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
