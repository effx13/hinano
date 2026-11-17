import { definePlugin } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { DevtoolsContext } from '../../context'
import type { DevtoolsContextValue } from '../../context'
import { SettingsTab } from './settings-tab'

export function settingsPlugin(context: DevtoolsContextValue): NoahPlugin {
  return definePlugin({
    id: 'settings',
    name: 'Settings',
    render: (container) =>
      render(
        () => (
          <DevtoolsContext.Provider value={context}>
            <SettingsTab />
          </DevtoolsContext.Provider>
        ),
        container,
      ),
  })
}
