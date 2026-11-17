import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { SettingsTab } from './settings-tab'
import css from './styles.css?inline'

/**
 * The Settings panel: theme, bundled integrations with autoload, loading
 * scripts by URL, and sections contributed by other plugins through the
 * `settings.section` extension point.
 */
export function settingsPlugin(): NoahPlugin {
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
