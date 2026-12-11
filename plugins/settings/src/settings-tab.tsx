import type { PluginContext, SettingsSection, ThemeSetting } from '@hinano/plugin-kit'
import { isSafeUrl } from '@hinano/plugin-kit'
import { ToolbarSelect } from '@hinano/ui/toolbar'
import { createSignal, For, Index, onCleanup, Show } from 'solid-js'
import { SectionView } from './section-view'

const THEMES: Array<{ value: ThemeSetting; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const SCALES = [80, 90, 100, 110, 125, 150].map((percent) => ({
  value: String(percent / 100),
  label: `${percent}%`,
}))

function useSubscription<T>(read: () => T, subscribe: (listener: () => void) => () => void) {
  const [value, setValue] = createSignal(read())
  onCleanup(subscribe(() => setValue(() => read())))
  return value
}

export function SettingsTab(props: { context: PluginContext }) {
  const { plugins, ui, extensions } = props.context

  const loaded = useSubscription(() => plugins.list(), plugins.subscribe)
  const autoload = useSubscription(() => plugins.autoload().slice(), plugins.subscribe)
  const hooks = useSubscription(() => plugins.hooks(), plugins.subscribe)
  const [detected, setDetected] = createSignal(plugins.detectedHooks())
  const [theme, setTheme] = createSignal(ui.themeSetting())
  const [scale, setScale] = createSignal(String(ui.scale()))
  const [sections, setSections] = createSignal<SettingsSection[]>(
    extensions.list('settings.section'),
  )

  const [url, setUrl] = createSignal('')
  const [status, setStatus] = createSignal<{ ok: boolean; text: string }>()
  const [busy, setBusy] = createSignal<string>()

  const timer = setInterval(() => setDetected(plugins.detectedHooks()), 2000)
  onCleanup(() => clearInterval(timer))
  onCleanup(extensions.subscribe('settings.section', setSections))

  const isLoaded = (id: string) => loaded().some((plugin) => plugin.id === id)

  const manifests = plugins.manifests()

  const load = async (target: string) => {
    setBusy(target)
    setStatus()

    try {
      await plugins.load(target)
      setStatus({ ok: true, text: `Loaded ${target}` })
    } catch (error) {
      setStatus({ ok: false, text: String((error as Error).message ?? error) })
    } finally {
      setBusy()
    }
  }

  const submitUrl = (event: SubmitEvent) => {
    event.preventDefault()
    const value = url().trim()

    if (!isSafeUrl(value)) {
      setStatus({ ok: false, text: 'Only http and https URLs can be loaded' })
      return
    }
    void load(value)
  }

  return (
    <div class="settings">
      <section>
        <h2>Appearance</h2>
        <div class="field">
          Theme
          <ToolbarSelect
            label="Theme"
            value={theme()}
            options={THEMES}
            onChange={(value) => {
              setTheme(value)
              ui.setThemeSetting(value)
            }}
          />
        </div>
        <div class="field">
          Size
          <ToolbarSelect
            label="Size"
            value={scale()}
            options={SCALES}
            onChange={(value) => {
              setScale(value)
              ui.setScale(+value)
            }}
          />
        </div>
        <button type="button" class="button" onClick={() => ui.resetLauncher()}>
          Reset launcher position
        </button>
      </section>

      <Show when={manifests.length}>
        <section>
          <h2>Integrations</h2>
          <For each={manifests}>
            {(manifest) => (
              <>
                <Show when={manifest.group}>
                  <h3>{manifest.group}</h3>
                </Show>
                <div class="integration">
                  <div class="integration-text">
                    <span class="integration-name">
                      {manifest.name}
                      <Show when={manifest.hook && detected().includes(manifest.hook)}>
                        <span class="badge">detected</span>
                      </Show>
                    </span>
                    <Show when={manifest.description}>
                      <span class="muted">{manifest.description}</span>
                    </Show>
                    <label class="check">
                      <input
                        type="checkbox"
                        checked={autoload().includes(manifest.id)}
                        onChange={(event) =>
                          plugins.setAutoload(manifest.id, event.currentTarget.checked)
                        }
                      />
                      Load automatically
                    </label>
                  </div>
                  <button
                    type="button"
                    class="button"
                    disabled={isLoaded(manifest.id) || busy() === manifest.id}
                    onClick={() => void load(manifest.id)}
                  >
                    {isLoaded(manifest.id)
                      ? 'Loaded'
                      : busy() === manifest.id
                        ? 'Loading…'
                        : 'Load'}
                  </button>
                </div>
              </>
            )}
          </For>
        </section>
      </Show>

      <section>
        <h2>Early hooks</h2>
        <p class="muted">Applies on reload.</p>
        <div class="hooks">
          <Index each={hooks()}>
            {(hook) => (
              <label class="check">
                <input
                  type="checkbox"
                  checked={hook().enabled}
                  onChange={(event) =>
                    plugins.setHookEnabled(hook().id, event.currentTarget.checked)
                  }
                />
                {hook().id}
              </label>
            )}
          </Index>
        </div>
      </section>

      <section>
        <h2>Load script</h2>
        <p class="muted">Scripts run with full access to this page. Only load code you trust.</p>
        <form class="row" onSubmit={submitUrl}>
          <input
            class="filter"
            type="url"
            inputmode="url"
            placeholder="https://example.com/plugin.js"
            autocapitalize="off"
            value={url()}
            onInput={(event) => setUrl(event.currentTarget.value)}
          />
          <button type="submit" class="button" disabled={!!busy()}>
            Load
          </button>
        </form>
        <Show when={status()}>
          {(current) => <p class={current().ok ? 'ok' : 'v-error'}>{current().text}</p>}
        </Show>
      </section>

      <For
        each={sections()
          .slice()
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))}
      >
        {(section) => <SectionView section={section} context={props.context} />}
      </For>

      <section>
        <h2>Plugins</h2>
        <For each={loaded().filter((plugin) => !plugin.preset)}>
          {(plugin) => (
            <div class="row">
              <span>{plugin.name}</span>
              <button type="button" class="button" onClick={() => plugins.remove(plugin.id)}>
                Remove
              </button>
            </div>
          )}
        </For>
      </section>

      <p class="muted">hinano v{props.context.version}</p>
    </div>
  )
}
