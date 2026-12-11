import * as agentModule from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import type { HinanoInstance, HinanoOptions } from '@hinano/core'
import * as hooksModule from '@hinano/hooks'
import { createEarlyIssues } from '@hinano/plugin-issues'
import * as networkModule from '@hinano/plugin-network/agent'
import * as protocolModule from '@hinano/protocol'
import { trustedScriptUrl } from '@hinano/plugin-kit'
import { resolveBase } from './base'
import type { UiModule } from './ui'

export { definePlugin, registerPlugin } from '@hinano/plugin-kit'

/** Version of the loaded hinano bundle, available as `Hinano.version`. */
export const version: string = __HINANO_VERSION__

interface GlobalState {
  agent: Agent
  instance?: HinanoInstance
  starting?: Promise<HinanoInstance>
}

const KEY = '__HINANO__'
const UI_KEY = '__HINANO_UI__'
const host = globalThis as unknown as Record<string, unknown>

// Browsers do not buffer CSP violation and failed load events, so keep them for the Issues panel.
const issues = createEarlyIssues()

host.__HINANO_SHARED__ ??= {
  agent: agentModule,
  protocol: protocolModule,
  network: networkModule,
  hooks: hooksModule,
  issues,
}
const { createAgent, runtimeDomain } = agentModule
const { networkDomain } = networkModule
const { installHooks } = hooksModule

const script = document.currentScript as HTMLScriptElement | null
const base = resolveBase(script?.src ?? '', version)
const nonce = script?.nonce || undefined
const dataset: DOMStringMap = script?.dataset ?? {}

function disabledHooks(): unknown {
  try {
    return JSON.parse(localStorage.getItem('hinano:settings')!).disabledHooks
  } catch {
    return undefined
  }
}

// Capture console output, errors, requests and issues from the moment the script runs.
function boot(): GlobalState {
  if (dataset.hooks !== 'false') installHooks({ exclude: disabledHooks() as string[] })
  issues.watch(true)
  return { agent: createAgent({ domains: [runtimeDomain, networkDomain] }) }
}

const state = (host[KEY] as GlobalState | undefined) ?? (host[KEY] = boot() as never)

function loadUi(): Promise<UiModule> {
  const loaded = host[UI_KEY] as UiModule | undefined
  if (loaded) return Promise.resolve(loaded)

  return new Promise((resolve, reject) => {
    const url = `${base}hinano-ui.js`
    const element = document.createElement('script')
    element.src = trustedScriptUrl(url)
    element.async = true
    element.charset = 'utf-8'
    element.integrity = __HINANO_UI_INTEGRITY__
    element.crossOrigin = 'anonymous'
    if (nonce) element.setAttribute('nonce', nonce)
    element.addEventListener('load', () => {
      element.remove()
      const ui = host[UI_KEY] as UiModule | undefined
      if (ui) resolve(ui)
      else reject(new Error('hinano-ui.js did not register'))
    })
    element.addEventListener('error', () => {
      element.remove()
      reject(
        new Error(
          `Failed to load ${url}. It must be reachable, allowed by the page's CSP, and from the same build as hinano.js ${version}: a version mismatch fails its integrity check.`,
        ),
      )
    })
    ;(document.head || document.documentElement).appendChild(element)
  })
}

/**
 * Starts the devtools UI and resolves with the instance, available as `Hinano.init()`.
 * Calling it again resolves with the same instance and ignores the new options.
 *
 * `hinano.js` itself only captures console output, errors, requests and the events behind the
 * Issues panel, and installs the early framework hooks, so it stays small and runs before
 * the app. The panels live in
 * `hinano-ui.js` next to it, which this loads (verified with Subresource Integrity) on first
 * use. The script tag starts it automatically once the page has loaded and the browser is
 * idle, unless the tag has `data-auto="false"`.
 *
 * Script tag attributes: `data-open="true"` loads the UI right away and opens the window,
 * `data-plugins="react,tanstack-query"` loads bundled integrations, `data-hooks="false"`
 * skips the early framework hooks, and `data-theme` (`light`, `dark` or `system`) sets the
 * default theme, used until the user picks one in Settings. The nonce of the script tag is
 * used for everything hinano injects.
 *
 * `hinano-ui.js` and the plugins always load from the exact version of this build, even when
 * the script tag names a range such as `@hinano/devtools@1`, because their integrity hashes
 * are fixed at build time. Scripts are loaded through a Trusted Types policy named `hinano`;
 * pages that restrict policy names need `trusted-types hinano` in their CSP.
 *
 * @param options - The same options as `init` from `@hinano/devtools`. The default panels are
 * always included and `plugins` are added after them.
 * @returns A promise for the running instance. It rejects, and logs a console error, when
 * `hinano-ui.js` cannot be loaded, for example because a CSP blocks it or it comes from a
 * different version than `hinano.js`; a later call tries again.
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-auto="false"></script>
 * <script>
 *   if (location.search.includes('debug')) Hinano.init({ defaultOpen: true })
 * </script>
 *
 * @example
 * Hinano.init().then((hinano) => hinano.load('react'))
 */
export function init(options: HinanoOptions = {}): Promise<HinanoInstance> {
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
      console.error('[hinano]', error)
      throw error
    },
  )
  return state.starting
}

/**
 * Removes the devtools UI and runs every plugin's cleanups, available as `Hinano.destroy()`.
 * Console and network capture keep running, so a later `Hinano.init()` shows everything that
 * happened in between. CSP violations and failed loads are kept for the Issues panel too, up
 * to 100.
 */
export function destroy(): void {
  state.instance?.destroy()
  state.instance = undefined
  state.starting = undefined
}

/**
 * Returns the current instance, available as `Hinano.get()`, or `undefined` while the UI has
 * not started yet or after {@link destroy}. Use {@link init} to wait for it.
 */
export function get(): HinanoInstance | undefined {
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
    () => undefined,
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
