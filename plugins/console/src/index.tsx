import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin, PluginContext } from '@noah/plugin-kit'
import type { RemoteObject } from '@noah/protocol'
import { render } from 'solid-js/web'
import { ConsoleTab } from './console-tab'
import { createConsoleStore } from './store'
import type { ConsoleStore } from './store'
import css from './styles.css?inline'

declare module '@noah/plugin-kit' {
  interface NoahCommands {
    /** Evaluates an expression in the console as if the user typed it. */
    'console.evaluate': (expression: string) => Promise<void>
    'console.clear': () => void
  }
}

// Elements is optional, so its command is looked up by name instead of imported.
type LooseCommands = {
  has(id: string): boolean
  execute(id: string, ...args: unknown[]): Promise<unknown>
}

function nodeRevealer(context: PluginContext) {
  const commands = context.commands as unknown as LooseCommands
  if (!commands.has('elements.revealObject')) return undefined
  return (value: RemoteObject) => {
    commands.execute('elements.revealObject', value.objectId).catch(() => {})
  }
}

/**
 * The Console panel: captured logs and errors, an expandable object viewer,
 * and a prompt with history and autocomplete that runs code in the page.
 */
export function consolePlugin(): NoahPlugin {
  let store: ConsoleStore | undefined

  return definePlugin({
    id: 'console',
    name: 'Console',
    order: 10,

    setup(context) {
      store = createConsoleStore(context.session, (count) =>
        context.ui.setBadge(count || undefined),
      )

      const offs = [
        context.commands.register('console.evaluate', (expression) => store!.evaluate(expression)),
        context.commands.register('console.clear', () => store!.clear()),
      ]

      return () => {
        offs.forEach((off) => off())
        store?.dispose()
      }
    },

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
      const dispose = render(
        () => (
          <ConsoleTab
            session={context.session}
            store={store!}
            onRevealNode={nodeRevealer(context)}
          />
        ),
        container,
      )

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export default consolePlugin
