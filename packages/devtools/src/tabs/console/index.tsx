import { definePlugin } from '@noah/plugin-kit'
import type { NoahPlugin } from '@noah/plugin-kit'
import { render } from 'solid-js/web'
import { ConsoleTab } from './console-tab'

export function consolePlugin(): NoahPlugin {
  return definePlugin({
    id: 'console',
    name: 'Console',
    render: (container, context) =>
      render(() => <ConsoleTab session={context.session} />, container),
  })
}
