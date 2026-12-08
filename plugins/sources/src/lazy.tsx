import { injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import type { FrameResource } from '@hinano/protocol'
import { codeViewerStyles } from '@hinano/ui/code-highlight'
import { RefreshIcon } from '@hinano/ui/icons'
import { SplitView } from '@hinano/ui/split-view'
import { FilterInput, Toolbar, ToolbarButton, ToolbarSelect } from '@hinano/ui/toolbar'
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { render } from 'solid-js/web'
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

export function mount(container: HTMLElement, context: PluginContext): Cleanup {
  const removeStyle = injectStyle(context.ui.root, codeViewerStyles + css, context.ui.nonce)
  const dispose = render(() => <SourcesPanel context={context} />, container)
  return () => {
    dispose()
    removeStyle()
  }
}
