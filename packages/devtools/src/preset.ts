import { runtimeDomain } from '@noah/agent'
import type { DomainFactory } from '@noah/agent'
import { consolePlugin } from '@noah/plugin-console'
import { elementsPlugin } from '@noah/plugin-elements'
import { infoPlugin } from '@noah/plugin-info'
import type { NoahPlugin } from '@noah/plugin-kit'
import { networkPlugin } from '@noah/plugin-network'
import { resourcesPlugin } from '@noah/plugin-resources'
import { settingsPlugin } from '@noah/plugin-settings'
import { sourcesPlugin } from '@noah/plugin-sources'

/**
 * Creates fresh instances of the default panels: Console, Elements, Network, Resources,
 * Sources, Info and Settings. {@link init} includes them automatically; use this with
 * `createNoah` or with `init({ defaults: false })` when you want to filter or reorder them.
 *
 * @returns New plugin objects on every call, so they can be added to a new instance.
 *
 * @example
 * import { defaultPlugins, init } from '@noah/devtools'
 *
 * init({
 *   defaults: false,
 *   plugins: defaultPlugins().filter((plugin) => plugin.id !== 'sources'),
 * })
 */
export function defaultPlugins(): NoahPlugin[] {
  return [
    consolePlugin(),
    elementsPlugin(),
    networkPlugin(),
    resourcesPlugin(),
    sourcesPlugin(),
    infoPlugin(),
    settingsPlugin(),
  ]
}

/**
 * Collects the page-side protocol domains of the given plugins, plus the `Runtime` domain
 * every panel relies on. Pass the result to `createAgent` to create the agent before the UI,
 * so it captures activity from page startup.
 *
 * @param plugins - Plugins whose `agent` domains should be included.
 * @returns Domain factories, `Runtime` first.
 *
 * @example
 * import { createAgent } from '@noah/agent'
 * import { agentDomains, defaultPlugins, init } from '@noah/devtools'
 *
 * const plugins = defaultPlugins()
 * const agent = createAgent({ domains: agentDomains(plugins) })
 * init({ defaults: false, plugins, agent })
 */
export function agentDomains(plugins: readonly NoahPlugin[]): DomainFactory[] {
  const factories = plugins.flatMap((plugin) => (plugin.agent ? [plugin.agent].flat() : []))
  return [runtimeDomain, ...factories]
}

export {
  consolePlugin,
  elementsPlugin,
  infoPlugin,
  networkPlugin,
  resourcesPlugin,
  settingsPlugin,
  sourcesPlugin,
}
