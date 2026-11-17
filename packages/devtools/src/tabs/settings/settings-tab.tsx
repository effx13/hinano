import { createSignal, For, onCleanup, Show } from 'solid-js'
import { useDevtools } from '../../context'
import type { ThemeSetting } from '../../utils/storage'

const CORE_PLUGINS = new Set([
  'console',
  'elements',
  'network',
  'application',
  'sources',
  'info',
  'settings',
])

export function SettingsTab() {
  const devtools = useDevtools()
  const [url, setUrl] = createSignal('')
  const [status, setStatus] = createSignal<{ ok: boolean; text: string }>()
  const [busy, setBusy] = createSignal<string>()

  const isLoaded = (id: string) => devtools.plugins().some((plugin) => plugin.id === id)
  const [detected, setDetected] = createSignal(devtools.detectedHooks())
  const timer = setInterval(() => setDetected(devtools.detectedHooks()), 2000)
  onCleanup(() => clearInterval(timer))

  const sortedBuiltins = () => {
    const found = detected()
    return devtools.builtins
      .slice()
      .sort(
        (a, b) =>
          Number(!!b.hook && found.includes(b.hook)) - Number(!!a.hook && found.includes(a.hook)),
      )
  }

  const toggleAutoload = (id: string, enabled: boolean) =>
    devtools.setSettings('autoload', (list) =>
      enabled ? Array.from(new Set(list.concat(id))) : list.filter((item) => item !== id),
    )

  const load = async (target: string) => {
    setBusy(target)
    setStatus()
    try {
      await devtools.load(target)
      setStatus({ ok: true, text: `Loaded ${target}` })
    } catch (error) {
      setStatus({ ok: false, text: String((error as Error).message ?? error) })
    } finally {
      setBusy()
    }
  }

  return (
    <div class="settings">
      <section>
        <h3>Appearance</h3>
        <label class="field">
          <span>Theme</span>
          <select
            class="select"
            value={devtools.settings.theme}
            onChange={(event) =>
              devtools.setSettings('theme', event.currentTarget.value as ThemeSetting)
            }
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <button type="button" class="button" onClick={() => devtools.setSettings('launcher', null)}>
          Reset launcher position
        </button>
      </section>

      <Show when={devtools.builtins.length}>
        <section>
          <h3>Integrations</h3>
          <For each={sortedBuiltins()}>
            {(manifest) => (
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
                      checked={devtools.settings.autoload.includes(manifest.id)}
                      onChange={(event) => toggleAutoload(manifest.id, event.currentTarget.checked)}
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
                  {isLoaded(manifest.id) ? 'Loaded' : busy() === manifest.id ? 'Loading…' : 'Load'}
                </button>
              </div>
            )}
          </For>
        </section>
      </Show>

      <section>
        <h3>Load script</h3>
        <form
          class="row"
          onSubmit={(event) => {
            event.preventDefault()
            if (url().trim()) void load(url().trim())
          }}
        >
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

      <section>
        <h3>Plugins</h3>
        <For each={devtools.plugins().filter((plugin) => !CORE_PLUGINS.has(plugin.id))}>
          {(plugin) => (
            <div class="row">
              <span>{plugin.name}</span>
              <button type="button" class="button" onClick={() => devtools.remove(plugin.id)}>
                Remove
              </button>
            </div>
          )}
        </For>
      </section>

      <p class="muted">noah v{devtools.version}</p>
    </div>
  )
}
