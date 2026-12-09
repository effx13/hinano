import type { NodeId } from '@hinano/protocol'
import type { PluginContext } from '@hinano/plugin-kit'
import { copyText, debounce } from '@hinano/plugin-kit'
import { ChevronLeftIcon, ChevronRightIcon, Icon, InspectIcon, RefreshIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'
import { Details } from './details'
import type { DomModel } from './model'
import { ActionSheet, EditorSheet } from './sheet'
import type { EditorRequest, SheetAction } from './sheet'
import { nodeLabel, Tree } from './tree'

const MoreIcon = () => (
  <Icon>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Icon>
)

interface Search {
  id: string
  count: number
  index: number
}

function message(reason: unknown): string {
  return String((reason as Error)?.message ?? reason)
}

function Breadcrumbs(props: { model: DomModel }) {
  let bar!: HTMLDivElement
  const crumbs = createMemo(() => {
    const id = props.model.selected()
    return id === undefined ? [] : props.model.path(id).filter((node) => node.nodeType === 1)
  })

  createEffect(on(crumbs, () => queueMicrotask(() => (bar.scrollLeft = bar.scrollWidth))))

  return (
    <div class="el-crumbs" ref={bar} aria-label="Selected element path">
      <For each={crumbs()}>
        {(node) => (
          <button
            type="button"
            class="el-crumb"
            classList={{ current: node.id === props.model.selected() }}
            onClick={() => props.model.reveal(node.id)}
          >
            {nodeLabel(node)}
          </button>
        )}
      </For>
    </div>
  )
}

export function ElementsPanel(props: { context: PluginContext; model: DomModel }) {
  const session = props.context.session
  const model = props.model
  const [picking, setPicking] = createSignal(false)
  const [query, setQuery] = createSignal('')
  const [search, setSearch] = createSignal<Search>()
  const [sheet, setSheet] = createSignal<NodeId>()
  const [editor, setEditor] = createSignal<EditorRequest>()
  const [collapsed, setCollapsed] = createSignal(
    props.context.storage.get<boolean>('detailsCollapsed', false) === true,
  )
  const [toast, setToast] = createSignal<string>()
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  const notify = (text: string) => {
    setToast(text)
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => setToast(undefined), 2500)
  }

  const run = (task: Promise<unknown>) => task.catch((reason) => notify(message(reason)))

  const collapse = (value: boolean) => {
    setCollapsed(value)
    props.context.storage.set('detailsCollapsed', value)
  }

  // Picker

  const togglePicker = () => {
    const next = !picking()
    setPicking(next)
    run(session.send('Overlay.setInspectMode', { mode: next ? 'searchForNode' : 'none' }))
  }

  const offs = [
    model.onInspect(() => setPicking(false)),
    session.on('Overlay.inspectModeCanceled', () => setPicking(false)),
    props.context.ui.onVisibilityChange((active) => {
      if (!active) setPicking(false)
      model.setActive(active)
    }),
  ]
  onCleanup(() => offs.forEach((off) => off()))

  // Search

  const showResult = async (current: Search) => {
    if (!current.count) return
    const { nodeIds } = await session.send('DOM.getSearchResults', {
      searchId: current.id,
      fromIndex: current.index,
      toIndex: current.index + 1,
    })
    if (nodeIds[0]) model.reveal(nodeIds[0])
  }

  let searched = ''

  const runSearch = async (text: string) => {
    searched = text
    const previous = search()
    if (previous)
      void session.send('DOM.discardSearchResults', { searchId: previous.id }).catch(() => {})
    if (!text.trim()) return setSearch(undefined)

    const { searchId, resultCount } = await session.send('DOM.performSearch', { query: text })
    const next = { id: searchId, count: resultCount, index: 0 }
    setSearch(next)
    await showResult(next)
  }

  const scheduleSearch = debounce((text: string) => void run(runSearch(text)), 300)
  onCleanup(() => scheduleSearch.cancel())

  const step = (delta: number) => {
    const current = search()
    if (!current?.count) return
    const next = { ...current, index: (current.index + delta + current.count) % current.count }
    setSearch(next)
    void run(showResult(next))
  }

  // Edit actions

  const editAttribute = (id: NodeId, name?: string) => {
    const node = model.get(id)
    if (!node) return
    const attributes = node.attributes()
    const index = attributes.findIndex((item, position) => position % 2 === 0 && item === name)
    const value = index >= 0 ? `${name}="${attributes[index + 1]!.replace(/"/g, '&quot;')}"` : ''
    setEditor({
      title: name ? `Edit attribute` : 'Add attribute',
      value,
      save: (text) =>
        session.send(
          'DOM.setAttributesAsText',
          name ? { nodeId: id, text, name } : { nodeId: id, text },
        ),
    })
  }

  const editText = (id: NodeId) => {
    const node = model.get(id)
    if (!node) return
    setEditor({
      title: 'Edit text',
      value: node.value(),
      multiline: true,
      save: (text) => session.send('DOM.setNodeValue', { nodeId: id, value: text }),
    })
  }

  const editHtml = (id: NodeId) => {
    setEditor({
      title: 'Edit as HTML',
      multiline: true,
      value: async () => (await session.send('DOM.getOuterHTML', { nodeId: id })).outerHTML,
      save: (html) => session.send('DOM.setOuterHTML', { nodeId: id, outerHTML: html }),
    })
  }

  const actionsFor = (id: NodeId): SheetAction[] => {
    const node = model.get(id)
    if (!node) return []
    const element = node.nodeType === 1
    const editable = element || node.nodeType === 3 || node.nodeType === 8
    const actions: SheetAction[] = []

    if (element) {
      const names = node.attributes().filter((_, index) => index % 2 === 0)
      for (const name of names.slice(0, 6)) {
        actions.push({ label: `Edit attribute "${name}"`, run: () => editAttribute(id, name) })
      }
      actions.push({ label: 'Add attribute', run: () => editAttribute(id) })
      actions.push({ label: 'Edit as HTML', run: () => editHtml(id) })
    }
    if (node.nodeType === 3 || node.nodeType === 8) {
      actions.push({ label: 'Edit text', run: () => editText(id) })
    }
    actions.push({
      label: 'Copy outerHTML',
      run: async () => {
        const { outerHTML } = await session.send('DOM.getOuterHTML', { nodeId: id })
        notify((await copyText(outerHTML)) ? 'Copied outerHTML' : 'Copy failed')
      },
    })
    if (element || node.nodeType === 3) {
      actions.push({
        label: 'Scroll into view',
        run: () => void run(session.send('DOM.scrollIntoViewIfNeeded', { nodeId: id })),
      })
    }
    actions.push({
      label: 'Store as global variable',
      run: async () => {
        const result = await run(session.send('DOM.storeAsGlobal', { nodeId: id }))
        if (!result) return
        const { name } = result as { name: string }
        notify(`Stored as ${name}`)
      },
    })
    if (editable) {
      actions.push({
        label: 'Delete node',
        danger: true,
        run: () => void run(session.send('DOM.removeNode', { nodeId: id })),
      })
    }
    return actions
  }

  const openActions = (id: NodeId) => {
    model.select(id)
    setSheet(id)
  }

  const handlers = {
    onActions: openActions,
    onEditAttribute: (id: NodeId, name: string) => editAttribute(id, name),
    onEditText: editText,
  }

  const sheetTitle = () => {
    const node = model.get(sheet())
    return node ? nodeLabel(node) : ''
  }

  return (
    <div class="el-panel">
      <Toolbar class="el-toolbar">
        <ToolbarButton
          label="Select an element in the page"
          active={picking()}
          onClick={togglePicker}
        >
          <InspectIcon />
        </ToolbarButton>
        <input
          class="filter el-search"
          type="search"
          placeholder="Find by text or selector"
          aria-label="Find by text or selector"
          autocapitalize="off"
          autocomplete="off"
          spellcheck={false}
          enterkeyhint="search"
          value={query()}
          onInput={(event) => {
            setQuery(event.currentTarget.value)
            scheduleSearch(event.currentTarget.value)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (search() && searched === query()) step(event.shiftKey ? -1 : 1)
            else scheduleSearch.flush()
          }}
        />
        <Show when={search()}>
          {(current) => (
            <span class="el-search-count">
              {current().count ? `${current().index + 1}/${current().count}` : '0'}
            </span>
          )}
        </Show>
        <ToolbarButton label="Previous match" disabled={!search()?.count} onClick={() => step(-1)}>
          <ChevronLeftIcon />
        </ToolbarButton>
        <ToolbarButton label="Next match" disabled={!search()?.count} onClick={() => step(1)}>
          <ChevronRightIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Node actions"
          disabled={model.selected() === undefined}
          onClick={() => {
            const id = model.selected()
            if (id !== undefined) openActions(id)
          }}
        >
          <MoreIcon />
        </ToolbarButton>
        <ToolbarButton label="Reload tree" onClick={() => void model.load()}>
          <RefreshIcon />
        </ToolbarButton>
      </Toolbar>

      <div class="el-body">
        <Show
          when={!model.error()}
          fallback={<EmptyState title="Could not read the page" description={model.error()} />}
        >
          <SplitView
            direction={collapsed() ? 'column' : 'auto'}
            collapsed={collapsed()}
            initial={0.45}
            first={
              <div class="el-main">
                <Tree model={model} handlers={handlers} />
                <Breadcrumbs model={model} />
              </div>
            }
            second={
              <Details
                session={session}
                model={model}
                collapsed={collapsed()}
                onCollapse={collapse}
              />
            }
          />
        </Show>
      </div>

      <Show when={toast()}>
        <div class="el-toast" role="status">
          {toast()}
        </div>
      </Show>
      <Show when={sheet()}>
        <ActionSheet
          title={sheetTitle()}
          actions={actionsFor(sheet()!)}
          onClose={() => setSheet(undefined)}
        />
      </Show>
      <Show when={editor()} keyed>
        {(request) => <EditorSheet request={request} onClose={() => setEditor(undefined)} />}
      </Show>
    </div>
  )
}
