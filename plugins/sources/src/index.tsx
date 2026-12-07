import { definePlugin, injectStyle } from '@noah/plugin-kit'
import type { NoahPlugin, PluginContext } from '@noah/plugin-kit'
import type { FrameResource } from '@noah/protocol'
import { codeViewerStyles } from '@noah/ui/code-highlight'
import { RefreshIcon } from '@noah/ui/icons'
import { SplitView } from '@noah/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSelect } from '@noah/ui/toolbar'
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { sourcesDomain } from './agent'
import { FileView } from './file-view'
import css from './styles.css?inline'
import { groupResources, ResourceTree } from './tree'

const TYPE_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'Script', label: 'Scripts' },
  { value: 'Stylesheet', label: 'Styles' },
  { value: 'Document', label: 'Documents' },
  { value: 'Image', label: 'Images' },
  { value: 'other', label: 'Other' },
] as const

const MAIN_TYPES = new Set(['Script', 'Stylesheet', 'Document', 'Image'])

const NARROW = 600

function SourcesPanel(props: { context: PluginContext }) {
  const { session, ui } = props.context
  let container!: HTMLDivElement
  const [resources, setResources] = createSignal<FrameResource[]>([])
  const [selected, setSelected] = createSignal<FrameResource>()
  const [filter, setFilter] = createSignal('')
  const [type, setType] = createSignal<string>('all')
  const [narrow, setNarrow] = createSignal(true)
  const [error, setError] = createSignal('')

  const load = async () => {
    try {
      const { frameTree } = await session.send('Page.getResourceTree', {})
      setResources(frameTree.resources)
      setError('')
    } catch (reason) {
      setError(String((reason as Error).message ?? reason))
    }
  }

  load()
  const offVisibility = ui.onVisibilityChange((visible) => visible && load())
  onCleanup(offVisibility)

  onMount(() => {
    const win = container.ownerDocument.defaultView ?? window
    const measure = () => setNarrow(container.clientWidth < NARROW)
    measure()
    const observer =
      typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(measure) : undefined
    observer?.observe(container)
    onCleanup(() => observer?.disconnect())
  })

  const groups = createMemo(() => {
    const text = filter().toLowerCase()
    const kind = type()
    const visible = resources().filter((resource) => {
      if (
        kind === 'other' ? MAIN_TYPES.has(resource.type) : kind !== 'all' && resource.type !== kind
      )
        return false
      return !text || resource.url.toLowerCase().includes(text) || resource.id.includes(text)
    })
    return groupResources(visible, location.origin)
  })

  const tree = () => (
    <div class="src-list">
      <Toolbar>
        <ToolbarButton label="Refresh" onClick={load}>
          <RefreshIcon />
        </ToolbarButton>
        <FilterInput value={filter()} onInput={setFilter} placeholder="Filter files" />
        <ToolbarSelect label="Type" value={type()} options={TYPE_FILTERS} onChange={setType} />
      </Toolbar>
      <Show when={error()}>
        <div class="src-notice">{error()}</div>
      </Show>
      <div class="src-list-body">
        <ResourceTree groups={groups()} selected={selected()?.id} onSelect={setSelected} />
      </div>
    </div>
  )

  const file = (back?: () => void) => (
    <Show when={selected()} keyed>
      {(resource) => <FileView session={session} resource={resource} onBack={back} />}
    </Show>
  )

  return (
    <div ref={container} class="src">
      <Show
        when={narrow()}
        fallback={
          <SplitView direction="row" initial={0.68} first={tree()} second={selected() && file()} />
        }
      >
        <Show when={selected()} fallback={tree()}>
          {file(() => setSelected(undefined))}
        </Show>
      </Show>
    </div>
  )
}

/**
 * Creates the Sources panel: the page's scripts, stylesheets, images and other files grouped by
 * origin, with a filter, a type picker, and a read-only viewer with syntax highlighting,
 * pretty-printing for JavaScript, CSS and JSON, image preview, and copy. Inline `<script>` and
 * `<style>` blocks and the HTML document are listed too.
 *
 * It is one of the default panels, so `init()` already adds it. Call the factory yourself only
 * when starting with `init({ defaults: false })` or composing noah with `createNoah`.
 *
 * The plugin installs {@link sourcesDomain} in the page agent and has no `setup` work: the file
 * list is read when the tab is first shown and again each time it becomes visible. Below 600 px
 * of width the list and the viewer take turns instead of sitting side by side.
 *
 * @remarks
 * File contents are fetched again from the page, so files on other origins without CORS
 * headers cannot be shown, and responses that changed since the page loaded show the new
 * version. Contents are cut at {@link MAX_CONTENT} characters.
 *
 * @returns A new plugin instance with id `sources`. Create one per noah instance.
 *
 * @example
 * import { init, sourcesPlugin } from '@noah/devtools'
 *
 * init({ defaults: false, plugins: [sourcesPlugin()] })
 */
export function sourcesPlugin(): NoahPlugin {
  return definePlugin({
    id: 'sources',
    name: 'Sources',
    order: 50,
    agent: sourcesDomain,

    render(container, context) {
      const removeStyle = injectStyle(context.ui.root, codeViewerStyles + css, context.ui.nonce)
      const dispose = render(() => <SourcesPanel context={context} />, container)

      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

export { sourcesDomain, MAX_CONTENT } from './agent'
export { prettyPrint } from './pretty'

export default sourcesPlugin
