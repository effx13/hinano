import { copyText, definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin, PluginContext } from '@noah/plugin-kit'
import type { PageInfo, TimingPhase } from '@noah/protocol'
import { CopyIcon, RefreshIcon } from '@noah/ui/icons'
import { EmptyState } from '@noah/ui/layout'
import { Toolbar, ToolbarButton, ToolbarSpacer } from '@noah/ui/toolbar'
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { infoDomain } from './agent'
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

function InfoPanel(props: { context: PluginContext }) {
  const { session, ui } = props.context
  const [info, setInfo] = createSignal<PageInfo>()
  const [error, setError] = createSignal('')
  const [status, setStatus] = createSignal('')
  let statusTimer: ReturnType<typeof setTimeout> | undefined

  const groups = createMemo(() => {
    const current = info()
    return current ? infoGroups(current, props.context.version) : []
  })

  const refresh = () =>
    session.send('Page.getInfo', {}).then(
      (result) => {
        setInfo(result.info)
        setError('')
      },
      (reason: Error) => setError(reason.message),
    )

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
      <div class="info-body">
        <Show
          when={!error()}
          fallback={<EmptyState title="Could not read page info" description={error()} />}
        >
          <For each={groups()}>
            {(group) => (
              <section class="info-group">
                <h3 class="info-title">{group.title}</h3>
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

/**
 * Creates the Info panel: page URL and title, browser and user agent, screen, viewport and
 * device pixel ratio, connection, memory, preferences such as dark mode and reduced motion,
 * and a navigation timing waterfall. "Copy all" copies everything as text for bug reports, and
 * "Reload page" reloads the inspected page.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing noah with `createNoah`.
 *
 * The plugin installs {@link infoDomain} in the page agent and has no `setup` work: the data is
 * read when the tab is first shown and again each time it becomes visible.
 *
 * @returns A new plugin instance with id `info`. Create one per noah instance.
 *
 * @example
 * import { init, infoPlugin } from '@noah/devtools'
 *
 * init({ defaults: false, plugins: [infoPlugin()] })
 *
 * @see {@link collectPageInfo} for the fields that are shown.
 */
export function infoPlugin(): NoahPlugin {
  return definePlugin({
    id: 'info',
    name: 'Info',
    order: 60,
    agent: infoDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <InfoPanel context={context} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export { collectPageInfo, infoDomain, navigationPhases } from './agent'

export default infoPlugin
