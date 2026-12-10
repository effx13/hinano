import { formatBytes } from '@hinano/plugin-kit'
import type { ResultOf, Session } from '@hinano/protocol'
import { EmptyState, Section } from '@hinano/ui/layout'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { clearSiteData } from '../page'
import { ConfirmButton, createTask, Page } from './common'

type Usage = ResultOf<'Storage.getUsageAndQuota'>

const POLL_MS = 1000

const STATES = [
  ['active', ''],
  ['waiting', 'waiting to activate'],
  ['installing', 'trying to install'],
] as const

const describe = (registration: ServiceWorkerRegistration) => ({
  scope: registration.scope,
  versions: STATES.flatMap(([key, label]) => {
    const worker = registration[key]
    const controls =
      worker && worker === navigator.serviceWorker.controller ? ', controls this page' : ''
    return worker ? [`${label || worker.state}${controls} · ${worker.scriptURL}`] : []
  }),
})

/** Storage usage, the button that clears site data, and the service workers of the origin. */
export function StorageView(props: { session: Session; active: () => boolean }) {
  const container: ServiceWorkerContainer | undefined = navigator.serviceWorker
  const [usage, setUsage] = createSignal<Usage>()
  const [workers, setWorkers] = createSignal<Array<ReturnType<typeof describe>>>([])
  const [notice, setNotice] = createSignal('')
  const [error, run] = createTask()

  const loadWorkers = async () => {
    const registrations = (await container?.getRegistrations()) ?? []
    const next = registrations.map(describe)
    if (JSON.stringify(next) !== JSON.stringify(workers())) setWorkers(next)
  }
  const refresh = async () => {
    setUsage(await props.session.send('Storage.getUsageAndQuota', {}))
    await loadWorkers()
  }
  const load = () => run(refresh)
  load()

  const timer = setInterval(() => {
    if (props.active()) loadWorkers().catch(() => undefined)
  }, POLL_MS)
  onCleanup(() => clearInterval(timer))

  const act = (action: () => Promise<string>) =>
    run(async () => {
      setNotice('')
      const message = await action()
      await refresh()
      setNotice(message)
    })

  const clear = () =>
    act(async () => {
      await clearSiteData(props.session)
      return 'Site data cleared.'
    })

  const update = (scope: string) =>
    act(async () => {
      const registration = await container!.getRegistration(scope)
      await registration?.update()
      return registration?.installing || registration?.waiting ? '' : 'No new version.'
    })

  const unregister = (scope: string) =>
    act(async () => {
      const { success } = await props.session.send('Storage.unregisterServiceWorker', { scope })
      return success ? '' : 'Could not unregister.'
    })

  return (
    <div class="rs-view">
      <Page trail={['Storage']} onRefresh={load} error={error()} notice={notice()}>
        <Section title="Usage">
          <Show when={usage()} keyed>
            {(value) => (
              <Show
                when={!value.unsupported}
                fallback={<p class="rs-meta">The Storage API is unavailable on this page.</p>}
              >
                <progress
                  class="rs-meter"
                  aria-label="Usage"
                  value={value.usage}
                  max={value.quota || 1}
                />
                <p class="rs-meta">
                  {formatBytes(value.usage)} of {formatBytes(value.quota)} used
                  {value.persisted === undefined
                    ? ''
                    : value.persisted
                      ? ' · persistent'
                      : ' · best effort'}
                </p>
              </Show>
            )}
          </Show>
          <div class="rs-meta">
            <ConfirmButton label="Clear site data" confirm="Clear all?" onConfirm={clear} />
            <p>Also unregisters service workers. HttpOnly cookies and hinano's settings stay.</p>
          </div>
        </Section>
        <Section title="Service workers">
          <For
            each={workers()}
            fallback={
              <EmptyState
                title={container ? 'No service workers' : 'Service workers are unavailable'}
                description={
                  container ? undefined : 'They need a secure context (https or localhost).'
                }
              />
            }
          >
            {(worker) => (
              <div class="rs-entry rs-editor">
                <div class="rs-url">{worker.scope}</div>
                <For each={worker.versions}>
                  {(version) => <div class="rs-hint">{version}</div>}
                </For>
                <div class="rs-actions">
                  <button type="button" class="button" onClick={() => update(worker.scope)}>
                    Update
                  </button>
                  <ConfirmButton
                    label="Unregister"
                    confirm="Confirm?"
                    onConfirm={() => unregister(worker.scope)}
                  />
                </div>
              </div>
            )}
          </For>
        </Section>
      </Page>
    </div>
  )
}
