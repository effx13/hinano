import { runtimeDomain } from '@hinano/agent'
import type { DomainFactory } from '@hinano/agent'
import { consolePlugin } from '@hinano/plugin-console'
import { elementsPlugin } from '@hinano/plugin-elements'
import { infoPlugin } from '@hinano/plugin-info'
import { issuesPlugin } from '@hinano/plugin-issues'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { networkPlugin } from '@hinano/plugin-network'
import { performancePlugin } from '@hinano/plugin-performance'
import { resourcesPlugin } from '@hinano/plugin-resources'
import { settingsPlugin } from '@hinano/plugin-settings'
import { sourcesPlugin } from '@hinano/plugin-sources'

/**
 * Creates fresh instances of the default panels: Console, Elements, Network, Resources,
 * Sources, Performance, Issues, Info and Settings. {@link init} includes them automatically;
 * use this with `createHinano` or with `init({ defaults: false })` when you want to filter or
 * reorder them.
 *
 * @returns New plugin objects on every call, so they can be added to a new instance.
 *
 * @example
 * import { defaultPlugins, init } from '@hinano/devtools'
 *
 * init({
 *   defaults: false,
 *   plugins: defaultPlugins().filter((plugin) => plugin.id !== 'sources'),
 * })
 */
export function defaultPlugins(): HinanoPlugin[] {
  return [
    consolePlugin(),
    elementsPlugin(),
    networkPlugin(),
    resourcesPlugin(),
    sourcesPlugin(),
    performancePlugin(),
    issuesPlugin(),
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
 * import { createAgent } from '@hinano/plugin-kit/agent'
 * import { agentDomains, defaultPlugins, init } from '@hinano/devtools'
 *
 * const plugins = defaultPlugins()
 * const agent = createAgent({ domains: agentDomains(plugins) })
 * init({ defaults: false, plugins, agent })
 */
export function agentDomains(plugins: readonly HinanoPlugin[]): DomainFactory[] {
  const factories = plugins.flatMap((plugin) => (plugin.agent ? [plugin.agent].flat() : []))
  return [runtimeDomain, ...factories]
}

export {
  consolePlugin,
  elementsPlugin,
  infoPlugin,
  issuesPlugin,
  networkPlugin,
  performancePlugin,
  resourcesPlugin,
  settingsPlugin,
  sourcesPlugin,
}
