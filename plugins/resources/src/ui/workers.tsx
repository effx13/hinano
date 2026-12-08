import { formatBytes } from '@hinano/plugin-kit'
import type { ResultOf, ServiceWorkerRegistrationInfo, Session } from '@hinano/protocol'
import { RefreshIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ToolbarButton } from '@hinano/ui/toolbar'
import { createSignal, For, Show } from 'solid-js'
import { ConfirmButton, Crumbs, errorMessage, Notice } from './common'

type Usage = ResultOf<'Storage.getUsageAndQuota'>

/** Storage usage and quota, plus service worker registrations. */
export function WorkersView(props: { session: Session }) {
  const [usage, setUsage] = createSignal<Usage>()
  const [workers, setWorkers] = createSignal<ServiceWorkerRegistrationInfo[]>([])
  const [unsupported, setUnsupported] = createSignal(false)
  const [error, setError] = createSignal('')

  const load = async () => {
    try {
      const [quota, registrations] = await Promise.all([
        props.session.send('Storage.getUsageAndQuota', {}),
        props.session.send('Storage.getServiceWorkers', {}),
      ])
      setUsage(quota)
      setWorkers(registrations.registrations)
      setUnsupported(!!registrations.unsupported)
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  load()

  const unregister = async (scope: string) => {
    try {
      const { success } = await props.session.send('Storage.unregisterServiceWorker', { scope })
      if (!success) setError(`Could not unregister ${scope}`)
      await load()
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }

  const percent = (value: Usage) =>
    value.quota ? Math.min(100, (value.usage / value.quota) * 100) : 0

  return (
    <div class="rs-view">
      <Crumbs trail={['Storage usage and service workers']}>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
      </Crumbs>
      <Notice text={error()} />
      <div class="rs-scroll">
        <section class="rs-block">
          <h2 class="rs-heading">Storage usage</h2>
          <Show when={usage()}>
            {(value) => (
              <Show
                when={!value().unsupported}
                fallback={<p class="rs-hint">The Storage API is unavailable on this page.</p>}
              >
                <div
                  class="rs-meter"
                  role="meter"
                  aria-valuenow={percent(value())}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span style={{ width: `${percent(value())}%` }} />
                </div>
                <p class="rs-meta">
                  {formatBytes(value().usage)} of {formatBytes(value().quota)} used
                  {value().persisted === undefined
                    ? ''
                    : value().persisted
                      ? ' · persistent'
                      : ' · best effort'}
                </p>
              </Show>
            )}
          </Show>
        </section>
        <section class="rs-block">
          <h2 class="rs-heading">Service workers</h2>
          <Show
            when={!unsupported()}
            fallback={<p class="rs-hint">Service workers are unavailable on this page.</p>}
          >
            <Show when={workers().length} fallback={<EmptyState title="No service workers" />}>
              <For each={workers()}>
                {(worker) => (
                  <div class="rs-entry rs-entry-row">
                    <span class="rs-row-main">
                      <span class="rs-url">{worker.scope}</span>
                      <span class="rs-row-sub">
                        {worker.state} · {worker.scriptURL || 'no script'}
                      </span>
                    </span>
                    <ConfirmButton
                      label="Unregister"
                      confirm="Confirm?"
                      onConfirm={() => unregister(worker.scope)}
                    />
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </section>
      </div>
    </div>
  )
}
