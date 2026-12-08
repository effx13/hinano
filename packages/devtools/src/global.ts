import * as agentModule from '@noah/agent'
import type { Agent } from '@noah/agent'
import type { NoahInstance, NoahOptions } from '@noah/core'
import * as hooksModule from '@noah/hooks'
import * as networkModule from '@noah/plugin-network/agent'
import * as protocolModule from '@noah/protocol'
import type { UiModule } from './ui'

export { definePlugin, registerPlugin } from '@noah/plugin-kit'

/** Version of the loaded noah bundle, available as `Noah.version`. */
export const version: string = __NOAH_VERSION__

interface GlobalState {
  agent: Agent
  instance?: NoahInstance
  starting?: Promise<NoahInstance>
}

const KEY = '__NOAH__'
const UI_KEY = '__NOAH_UI__'
const host = globalThis as unknown as Record<string, unknown>

host.__NOAH_SHARED__ ??= {
  agent: agentModule,
  protocol: protocolModule,
  network: networkModule,
  hooks: hooksModule,
}
const { createAgent, runtimeDomain } = agentModule
const { networkDomain } = networkModule
const { installHooks } = hooksModule

const script = document.currentScript as HTMLScriptElement | null
const src = script?.src ?? ''
const base = src
  ? src.slice(0, src.lastIndexOf('/') + 1)
  : `https://cdn.jsdelivr.net/npm/@noah/devtools@${version}/dist/`
const nonce = script?.nonce || undefined
const dataset: DOMStringMap = script?.dataset ?? {}

function disabledHooks(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem('noah:settings') ?? '{}') as {
      disabledHooks?: string[]
    }
    return saved.disabledHooks ?? []
  } catch {
    return []
  }
}

// Capture console output, errors and requests from the moment the script runs.
function boot(): GlobalState {
  if (dataset.hooks !== 'false') installHooks({ exclude: disabledHooks() })
  return { agent: createAgent({ domains: [runtimeDomain, networkDomain] }) }
}

const state = (host[KEY] as GlobalState | undefined) ?? (host[KEY] = boot() as never)

function loadUi(): Promise<UiModule> {
  const loaded = host[UI_KEY] as UiModule | undefined
  if (loaded) return Promise.resolve(loaded)

  return new Promise((resolve, reject) => {
    const element = document.createElement('script')
    element.src = `${base}noah-ui.js`
    element.async = true
    element.integrity = __NOAH_UI_INTEGRITY__
    element.crossOrigin = 'anonymous'
    if (nonce) element.setAttribute('nonce', nonce)
    element.addEventListener('load', () => {
      element.remove()
      const ui = host[UI_KEY] as UiModule | undefined
      if (ui) resolve(ui)
      else reject(new Error('noah-ui.js did not register'))
    })
    element.addEventListener('error', () => {
      element.remove()
      reject(new Error(`Failed to load ${element.src}`))
    })
    ;(document.head || document.documentElement).appendChild(element)
  })
}

/**
 * Starts the devtools UI and resolves with the instance, available as `Noah.init()`.
 * Calling it again resolves with the same instance and ignores the new options.
 *
 * `noah.js` itself only captures console output, errors and requests and installs the
 * early framework hooks, so it stays small and runs before the app. The panels live in
 * `noah-ui.js` next to it, which this loads (verified with Subresource Integrity) on first
 * use. The script tag starts it automatically once the page has loaded and the browser is
 * idle, unless the tag has `data-auto="false"`.
 *
 * Script tag attributes: `data-open="true"` loads the UI right away and opens the window,
 * `data-plugins="react,tanstack-query"` loads bundled integrations, `data-hooks="false"`
 * skips the early framework hooks, and `data-theme` (`light`, `dark` or `system`) sets the
 * initial theme. The nonce of the script tag is used for everything noah injects.
 *
 * @param options - The same options as `init` from `@noah/devtools`. The default panels are
 * always included and `plugins` are added after them.
 * @returns A promise for the running instance. It rejects when `noah-ui.js` cannot be
 * loaded, for example because a CSP blocks it; a later call tries again.
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@noah/devtools/dist/noah.js" data-auto="false"></script>
 * <script>
 *   if (location.search.includes('debug')) Noah.init({ defaultOpen: true })
 * </script>
 *
 * @example
 * Noah.init().then((noah) => noah.load('react'))
 */
export function init(options: NoahOptions = {}): Promise<NoahInstance> {
  if (state.instance) return Promise.resolve(state.instance)

  state.starting ??= loadUi().then(
    (ui) => {
      state.instance ??= ui.create(version, {
        pluginBaseUrl: `${base}plugins/`,
        nonce,
        hooks: false,
        ...options,
        agent: state.agent,
      })
      return state.instance
    },
    (error: unknown) => {
      state.starting = undefined
      throw error
    },
  )
  return state.starting
}

/**
 * Removes the devtools UI and runs every plugin's cleanups, available as `Noah.destroy()`.
 * Console and network capture keep running, so a later `Noah.init()` shows everything that
 * happened in between.
 */
export function destroy(): void {
  state.instance?.destroy()
  state.instance = undefined
  state.starting = undefined
}

/**
 * Returns the current instance, available as `Noah.get()`, or `undefined` while the UI has
 * not started yet or after {@link destroy}. Use {@link init} to wait for it.
 */
export function get(): NoahInstance | undefined {
  return state.instance
}

function start() {
  const theme = dataset.theme
  init({
    defaultOpen: dataset.open === 'true' ? true : undefined,
    theme: theme === 'light' || theme === 'dark' || theme === 'system' ? theme : undefined,
  }).then(
    (instance) => {
      dataset.plugins?.split(',').forEach((id) => {
        instance.load(id.trim()).catch(() => undefined)
      })
    },
    (error: unknown) => console.warn('[noah]', error),
  )
}

function whenIdle(callback: () => void) {
  const idle = () =>
    'requestIdleCallback' in window
      ? requestIdleCallback(callback, { timeout: 1500 })
      : setTimeout(callback, 50)
  if (document.readyState === 'complete') idle()
  else window.addEventListener('load', idle, { once: true })
}

if (state.instance) {
  state.instance.show()
} else if (dataset.auto !== 'false') {
  if (dataset.open === 'true') start()
  else whenIdle(start)
}
