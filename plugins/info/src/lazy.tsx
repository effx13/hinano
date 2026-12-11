import { copyText, injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import type { PageInfo, TimingPhase } from '@hinano/protocol'
import { CopyIcon, RefreshIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarSpacer } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { extraRows } from './extra'
import type { ExtraRows } from './extra'
import { infoGroups, infoText, ms } from './rows'
import css from './styles.css?inline'

function Timing(props: { phases: TimingPhase[] }) {
  const total = () => Math.max(1, ...props.phases.map((phase) => phase.end))

  return (
    <div class="info-timing">
      <For each={props.phases}>
        {(phase) => (
          <div class="info-phase">
            <span class="info-phase-name">{phase.name}</span>
            <span class="info-phase-track">
              <span
                class="info-phase-bar"
                style={{
                  left: `${(phase.start / total()) * 100}%`,
                  width: `max(2px, ${((phase.end - phase.start) / total()) * 100}%)`,
                }}
              />
            </span>
            <span class="info-phase-time">{ms(phase.end - phase.start)}</span>
          </div>
        )}
      </For>
    </div>
  )
}

function InfoPanel(props: { context: PluginContext; container: HTMLElement }) {
  const { session, ui } = props.context
  const [info, setInfo] = createSignal<PageInfo>()
  const [extra, setExtra] = createSignal<ExtraRows>({})
  const [error, setError] = createSignal('')
  const [status, setStatus] = createSignal('')
  let statusTimer: ReturnType<typeof setTimeout> | undefined

  const groups = createMemo(() => {
    const current = info()
    return current ? infoGroups(current, props.context.version, extra()) : []
  })

  const refresh = () => {
    extraRows(window, props.container).then(setExtra, () => undefined)
    return session.send('Page.getInfo', {}).then(
      (result) => {
        setInfo(result.info)
        setError('')
      },
      (reason: Error) => setError(reason.message),
    )
  }

  const flash = (text: string) => {
    setStatus(text)
    clearTimeout(statusTimer)
    statusTimer = setTimeout(() => setStatus(''), 1500)
  }

  const copyAll = async () => flash((await copyText(infoText(groups()))) ? 'Copied' : 'Copy failed')

  const reload = () => session.send('Page.reload', {}).catch(() => undefined)

  refresh()
  const offVisibility = ui.onVisibilityChange((active) => active && refresh())
  onCleanup(() => {
    offVisibility()
    clearTimeout(statusTimer)
  })

  return (
    <div class="info">
      <Toolbar>
        <ToolbarButton label="Refresh" onClick={refresh}>
          <RefreshIcon />
        </ToolbarButton>
        <ToolbarButton label="Copy all" onClick={copyAll}>
          <CopyIcon />
        </ToolbarButton>
        <span class="info-status" role="status">
          {status()}
        </span>
        <ToolbarSpacer />
        <button type="button" class="button info-reload" onClick={reload}>
          Reload page
        </button>
      </Toolbar>
      <div class="info-body" tabindex="0">
        <Show
          when={!error()}
          fallback={<EmptyState title="Could not read page info" description={error()} />}
        >
          <For each={groups()}>
            {(group) => (
              <section class="info-group">
                <h2 class="info-title">{group.title}</h2>
                <dl class="info-list">
                  <For each={group.rows}>
                    {([key, value]) => (
                      <div class="info-row">
                        <dt>{key}</dt>
                        <dd>{value}</dd>
                      </div>
                    )}
                  </For>
                </dl>
                <Show when={group.phases?.length}>
                  <Timing phases={group.phases!} />
                </Show>
              </section>
            )}
          </For>
        </Show>
      </div>
    </div>
  )
}

export function mount(container: HTMLElement, context: PluginContext): Cleanup {
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
  const dispose = render(() => <InfoPanel context={context} container={container} />, container)
  return () => {
    dispose()
    removeStyle()
  }
}
