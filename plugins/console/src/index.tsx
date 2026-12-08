import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import type { HinanoPlugin, PluginContext } from '@hinano/plugin-kit'
import type { RemoteObject } from '@hinano/protocol'
import { render } from 'solid-js/web'
import { ConsoleTab } from './console-tab'
import { createConsoleStore } from './store'
import type { ConsoleStore } from './store'
import css from './styles.css?inline'

declare module '@hinano/plugin-kit' {
  interface HinanoCommands {
    /**
     * Runs code in the page as if the user typed it at the console prompt. The code and its
     * result (or thrown error) are added to the console log. It runs in REPL mode, so top-level
     * `await` works and `let`/`const` can be declared again. It is not added to the prompt
     * history.
     *
     * Provided by {@link consolePlugin}. Resolves once the result is logged.
     *
     * @example
     * await context.commands.execute('console.evaluate', 'document.title')
     */
    'console.evaluate': (expression: string) => Promise<void>
    /**
     * Empties the console log, resets the error badge, and discards the messages the page agent
     * buffered so they are not replayed. Same as the clear button in the Console toolbar.
     *
     * Provided by {@link consolePlugin}.
     */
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
 * Creates the Console panel: `console.*` output and uncaught errors from the page, an
 * expandable object viewer, and a prompt with history and autocomplete that runs code in the
 * page.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing hinano with `createHinano`.
 *
 * Besides the tab, the plugin:
 * - starts collecting messages in `setup`, so the log is complete when the tab is first opened;
 * - shows the number of errors (`console.error`, failed `console.assert` and uncaught
 *   exceptions) since the last clear as the tab badge;
 * - registers the `console.evaluate` and `console.clear` commands;
 * - links logged DOM nodes to the Elements panel when the `elements.revealObject` command is
 *   registered by the time the Console tab first renders.
 *
 * @remarks
 * Messages are captured by the page agent's runtime domain, which hinano always installs, so
 * logs from before the panel opened are kept. The log keeps the last 1000 entries. Prompt
 * history (last 100 entries) is saved in `localStorage` under `hinano:history`.
 *
 * @returns A new plugin instance with id `console`. Create one per hinano instance.
 *
 * @example
 * import { init, consolePlugin } from '@hinano/devtools'
 *
 * init({ defaults: false, plugins: [consolePlugin()] })
 */
export function consolePlugin(): HinanoPlugin {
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
