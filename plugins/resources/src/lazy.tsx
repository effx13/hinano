import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { Tabs } from '@hinano/ui/layout'
import { SessionContext } from '@hinano/ui/remote-object'
import { createSignal, Match, onCleanup, Switch } from 'solid-js'
import { render } from 'solid-js/web'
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

export function mount(container: HTMLElement, context: PluginContext): Cleanup {
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(() => <ResourcesPanel context={context} />, container)
  return () => {
    dispose()
    removeStyle()
  }
}
