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

/** Creates the default panels: Console, Elements, Network, Resources, Sources, Info and Settings. */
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

/** Page-side domains of the given plugins, plus the runtime domain every panel relies on. */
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
