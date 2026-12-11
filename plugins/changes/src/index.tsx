import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createJournal } from './journal'
import type { Journal } from './journal'
import { ChangesPanel } from './panel'
import css from './styles.css?inline'
import { watchEdits } from './watch'
import type { AgentAccess } from './watch'

let agent: AgentAccess | undefined
let journal: Journal | undefined

/**
 * Changes panel, like the one in Chrome DevTools: what you edited through hinano since the
 * page loaded, as a diff against the original.
 *
 * It lists inline styles, stylesheet rules, attributes, text, HTML and deletions from the Elements
 * panel, and `localStorage` and `sessionStorage` edits from the Resources panel. Repeated edits collapse
 * into one change, and editing something back to its original removes it. Style changes can be
 * copied as CSS rules, any change can be reverted, and tapping an element's name selects it in
 * Elements. The tab's badge counts the changes.
 *
 * @remarks
 * Only edits made after the plugin loads are recorded, so add it at startup to catch them all.
 * Changes the page makes are not listed, except inside HTML you replaced, where they show up
 * with your next edit of it. Cookie, IndexedDB and Cache Storage edits are not listed, nor is
 * code run in the Console. Nothing is kept across a reload, and removing the plugin leaves the
 * edits in the page.
 *
 * Reverting an HTML edit puts the original node back, with its event listeners. When the page
 * has meanwhile removed an edited node, the change can only be dismissed.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { changesPlugin } from '@hinano/devtools/changes'
 *
 * init({ plugins: [changesPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="changes"></script>
 */
export const changesPlugin = definePlugin({
  id: 'changes',
  name: 'Changes',
  agent: ({ call, store, target }) => {
    agent = {
      call: call as AgentAccess['call'],
      getObject: (id) => store.get(id),
      register: (value) => store.register(value, 'changes'),
      release: () => store.releaseGroup('changes'),
      target,
    }
    return { names: [], handlers: {} }
  },
  setup(context) {
    const created = createJournal()
    journal = created
    const offs = [
      created.subscribe(() => context.ui.setBadge(created.list().length || undefined)),
      watchEdits(context.session, agent!, created),
    ]
    return () => {
      offs.forEach((off) => off())
      if (journal === created) journal = agent = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <ChangesPanel context={context} journal={journal!} agent={agent!} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default changesPlugin
