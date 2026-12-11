import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { SettingsTab } from './settings-tab'
import css from './styles.css?inline'

/**
 * Creates the Settings panel, the host for hinano-wide preferences and for other plugins'
 * settings. It shows, in order:
 * - Appearance: light, dark or system theme, and a button that moves the floating launcher
 *   back to its corner;
 * - Integrations (only when the build ships bundled plugins, as the script-tag build does):
 *   each lazy integration with a Load button and a "Load automatically" switch, grouped by
 *   {@link PluginManifest.group}, with those whose early hook detected their framework marked;
 * - Early hooks: a checkbox per early framework hook (React, Vue, ...). Unchecked hooks are
 *   not installed from the next page load on;
 * - Load script: loads any `http(s)` script or module URL as a plugin;
 * - every `settings.section` contribution, sorted by `order`;
 * - plugins loaded at runtime (integrations, scripts, `registerPlugin`), each with a Remove
 *   button. Plugins passed to `init()` are not listed.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`. It sorts
 * last among the tabs (`order` 1000).
 *
 * @remarks
 * Sections that use `fields` are rendered for you and saved in the contributing plugin's
 * storage (`localStorage` key `hinano:plugin:<section id>:<field key>`); use `render` for anything
 * else. Without this plugin, `settings.section` contributions are collected but never shown.
 * "Load script" runs the code with full access to the page, so only load URLs you trust.
 *
 * @returns A new plugin instance with id `settings`. Create one per hinano instance.
 *
 * @example
 * import { init, consolePlugin, settingsPlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [consolePlugin(), settingsPlugin()] })
 *
 * @example
 * context.extensions.contribute('settings.section', {
 *   id: context.id,
 *   title: 'My plugin',
 *   fields: [{ key: 'verbose', label: 'Verbose logging', type: 'boolean' }],
 * })
 */
export function settingsPlugin(): HinanoPlugin {
  return definePlugin({
    id: 'settings',
    name: 'Settings',
    order: 1000,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(() => <SettingsTab context={context} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default settingsPlugin
