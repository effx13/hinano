import type { ObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import type { NodeId } from '@hinano/protocol'
import { ChevronDownIcon, ChevronRightIcon, InspectIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState, Section } from '@hinano/ui/layout'
import { SplitView } from '@hinano/ui/split-view'
import { Toolbar, ToolbarButton, ToolbarDivider } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Index, onCleanup, Show } from 'solid-js'
import type { InspectorAdapter, InspectorSection } from './adapter'
import { findByElement, flattenTree, identityOf, isEditable, parseLike, pathTo, safe } from './tree'

const POLL_MS = 1000
const GROUP = 'hinano-inspector'
const REVEAL = 'elements.revealObject'

type Host = Record<string, unknown>

function ValueField(props: { value: string | number | boolean; onCommit: (text: string) => void }) {
  const [editing, setEditing] = createSignal(false)
  let shown = String(props.value)

  return (
    <Show
      when={typeof props.value !== 'boolean'}
      fallback={
        <input
          type="checkbox"
          class="inspector-check"
          checked={props.value as boolean}
          onChange={(event) => props.onCommit(String(event.currentTarget.checked))}
        />
      }
    >
      <input
        class="inspector-field"
        classList={{
          'v-string': typeof props.value === 'string',
          'v-number': typeof props.value === 'number',
        }}
        inputMode={typeof props.value === 'number' ? 'decimal' : undefined}
        value={editing() ? shown : (shown = String(props.value))}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(event) => props.onCommit(event.currentTarget.value)}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </Show>
  )
}

function SectionView(props: { section: InspectorSection; version: number }) {
  const [error, setError] = createSignal('')
  const entries = () => {
    void props.version
    const value = props.section.value
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? safe(() => Object.entries(value as Record<string, unknown>), [])
      : undefined
  }

  const commit = (key: string, previous: unknown, text: string) => {
    try {
      props.section.edit!(key, parseLike(previous, text))
      setError('')
    } catch (reason) {
      setError(`${key}: ${(reason as Error).message}`)
    }
  }

  return (
    <Section title={props.section.title}>
      <Show when={entries()} fallback={<JsonTree value={props.section.value} expandDepth={1} />}>
        {(list) => (
          <Show when={list().length} fallback={<div class="inspector-note">Empty</div>}>
            <dl class="inspector-values">
              <Index each={list()}>
                {(entry) => (
                  <div class="inspector-entry">
                    <Show
                      when={props.section.edit && isEditable(entry()[1])}
                      fallback={<JsonTree value={entry()[1]} name={entry()[0]} expandDepth={0} />}
                    >
                      <dt class="inspector-key">{entry()[0]}</dt>
                      <dd>
                        <ValueField
                          value={entry()[1] as string | number | boolean}
                          onCommit={(text) => commit(entry()[0], entry()[1], text)}
                        />
                      </dd>
                    </Show>
                  </div>
                )}
              </Index>
            </dl>
          </Show>
        )}
      </Show>
      <Show when={error()}>
        <div class="inspector-error">{error()}</div>
      </Show>
    </Section>
  )
}

/**
 * The component inspector: a tree of components with tap-to-pick, highlighting, and the
 * selected component's details from {@link InspectorAdapter.sections}.
 *
 * Most plugins use {@link inspectorPlugin} instead, which renders this with the plugin's
 * styles. Use the component directly to put the inspector inside a larger panel.
 *
 * @param props.adapter - Describes the framework's component tree.
 * @param props.context - The plugin context the panel was rendered with.
 * @param props.objects - Access to the agent's object store, from `createObjectAccess()` of
 * `@hinano/plugin-kit/agent`, with its `domain` listed in your plugin's `agent`. Picking, highlighting
 * and "Show in Elements" hand elements to the page agent through it; without it they do
 * nothing.
 *
 * @example
 * ```tsx
 * const objects = createObjectAccess()
 *
 * export const widgetsPlugin = definePlugin({
 *   id: 'widgets',
 *   name: 'Widgets',
 *   agent: objects.domain,
 *   render(container, context) {
 *     const removeStyle = injectStyle(context.ui.root, inspectorStyles, context.ui.nonce)
 *     const dispose = render(
 *       () => <ComponentInspector adapter={widgetsAdapter} context={context} objects={objects} />,
 *       container,
 *     )
 *     return () => {
 *       dispose()
 *       removeStyle()
 *     }
 *   },
 * })
 * ```
 */
export function ComponentInspector<N extends object>(props: {
  adapter: InspectorAdapter<N>
  context: PluginContext
  objects?: ObjectAccess
}) {
  const adapter = props.adapter
  const objects = props.objects
  const { session, commands, ui } = props.context
  const host = globalThis as unknown as Host
  const [version, setVersion] = createSignal(0)
  const [toggled, setToggled] = createSignal<ReadonlyMap<unknown, boolean>>(new Map())
  const [selectedId, setSelectedId] = createSignal<unknown>()
  const [filter, setFilter] = createSignal('')
  const [picking, setPicking] = createSignal(false)
  const [status, setStatus] = createSignal('')

  const bump = () => setVersion((value) => value + 1)
  let timer: ReturnType<typeof setInterval> | undefined
  const poll = (active: boolean) => {
    clearInterval(timer)
    timer = active ? setInterval(bump, POLL_MS) : undefined
  }
  poll(true)
  onCleanup(() => clearInterval(timer))
  onCleanup(
    ui.onVisibilityChange((active) => {
      poll(active)
      if (active) bump()
      else hide()
    }),
  )
  if (adapter.subscribe) onCleanup(adapter.subscribe(bump))

  const rows = createMemo(() => (version(), flattenTree(adapter, toggled(), filter())))
  const selected = createMemo(() => {
    version()
    const id = selectedId()
    if (id === undefined) return undefined
    return rows().find((row) => row.id === id)?.node ?? findNode(id)
  })

  function findNode(id: unknown): N | undefined {
    const visit = (node: N): N | undefined => {
      if (identityOf(adapter, node) === id) return node
      for (const child of safe(() => adapter.children(node), [])) {
        const found = visit(child)
        if (found) return found
      }
      return undefined
    }
    for (const root of safe(() => adapter.roots(), [])) {
      const found = visit(root)
      if (found) return found
    }
    return undefined
  }

  const nodeIdOf = async (element: Element): Promise<NodeId | undefined> => {
    const objectId = objects?.register(element, GROUP)
    if (!objectId) return undefined
    try {
      return (await session.send('DOM.requestNode', { objectId })).nodeId
    } finally {
      objects!.release(objectId)
    }
  }

  let overlayReady: Promise<unknown> | undefined
  const overlay = () =>
    (overlayReady ??= Promise.all([
      session.send('DOM.enable', {}),
      session.send('Overlay.enable', {}),
    ]).catch(() => undefined))

  const elementsOf = (node: N) =>
    safe(() => adapter.elements?.(node) ?? [], [] as readonly Element[])

  let highlightToken = 0
  const highlight = async (node: N | undefined) => {
    const token = ++highlightToken
    const element = node && elementsOf(node).find((item) => item.isConnected)
    if (!element) return hide()
    try {
      await overlay()
      const nodeId = await nodeIdOf(element)
      if (nodeId !== undefined && token === highlightToken) {
        await session.send('Overlay.highlightNode', { nodeId })
      }
    } catch {}
  }

  function hide() {
    highlightToken++
    session.send('Overlay.hideHighlight', {}).catch(() => undefined)
  }

  const select = (node: N) => {
    setSelectedId(identityOf(adapter, node))
    void highlight(node)
  }

  const reveal = (id: unknown) => {
    const path = pathTo(adapter, id)
    if (!path) return false
    const next = new Map(toggled())
    path.slice(0, -1).forEach((item) => next.set(item, true))
    setToggled(next)
    setFilter('')
    setSelectedId(id)
    return true
  }

  const finishPicking = () => {
    setPicking(false)
    session.send('Overlay.setInspectMode', { mode: 'none' }).catch(() => undefined)
  }

  onCleanup(
    session.on('Overlay.inspectNodeRequested', async ({ nodeId }) => {
      if (!picking()) return
      finishPicking()
      try {
        const { object } = await session.send('DOM.resolveNode', { nodeId, objectGroup: GROUP })
        const picked = object.objectId
          ? ((objects?.resolve(object.objectId) as Element | undefined) ?? null)
          : null
        objects?.releaseGroup(GROUP)
        let node: N | undefined
        if (adapter.find) {
          for (let element = picked; element && !node; element = element.parentElement) {
            const current = element
            node = safe(() => adapter.find!(current), undefined)
          }
        } else if (picked) {
          node = findByElement(adapter, picked)
        }
        if (node && reveal(identityOf(adapter, node))) void highlight(node)
        else setStatus(`No ${adapter.framework} component there`)
      } catch {}
    }),
  )
  onCleanup(session.on('Overlay.inspectModeCanceled', () => setPicking(false)))
  onCleanup(() => {
    if (picking()) finishPicking()
    hide()
    objects?.releaseGroup(GROUP)
  })

  const togglePicking = async () => {
    if (picking()) return finishPicking()
    setStatus('')
    await overlay()
    setPicking(true)
    session.send('Overlay.setInspectMode', { mode: 'searchForNode' }).catch(() => setPicking(false))
  }

  const toggle = (id: unknown, expanded: boolean) => {
    const next = new Map(toggled())
    next.set(id, !expanded)
    setToggled(next)
  }

  const showInElements = async (node: N) => {
    const element = elementsOf(node).find((item) => item.isConnected)
    if (!element) {
      setStatus('This component has no element')
      return
    }
    const objectId = objects?.register(element, GROUP)
    // The command is declared by the Elements plugin, which this package does not depend on.
    const registry = commands as unknown as {
      has(id: string): boolean
      execute(id: string, objectId: string): Promise<void>
    }
    if (!objectId) return
    try {
      if (registry.has(REVEAL)) await registry.execute(REVEAL, objectId)
      else setStatus('The Elements panel is not loaded')
    } finally {
      objects!.release(objectId)
    }
  }

  const log = (node: N) => {
    let index = 1
    while (`$c${index}` in host) index++
    host[`$c${index}`] = node
    console.log(`${adapter.name(node)} → $c${index}`, node)
    setStatus(`Stored as $c${index} and logged to the console`)
  }

  return (
    <div class="inspector">
      <Toolbar>
        <ToolbarButton
          label={picking() ? 'Cancel picking' : 'Pick a component on the page'}
          active={picking()}
          onClick={togglePicking}
        >
          <InspectIcon />
        </ToolbarButton>
        <ToolbarDivider />
        <input
          type="search"
          class="filter"
          placeholder={`Filter ${adapter.framework} components`}
          aria-label="Filter components"
          value={filter()}
          onInput={(event) => setFilter(event.currentTarget.value)}
        />
      </Toolbar>
      <Show when={status()}>
        <div class="inspector-status" role="status">
          {status()}
        </div>
      </Show>
      <Show
        when={rows().length || filter()}
        fallback={
          <EmptyState
            title={adapter.empty?.title ?? `No ${adapter.framework} components on this page`}
            description={adapter.empty?.description}
          />
        }
      >
        <SplitView
          first={
            <ol class="inspector-tree" role="tree" aria-label={`${adapter.framework} components`}>
              <For each={rows()}>
                {(row) => (
                  <li
                    role="treeitem"
                    class="inspector-row"
                    aria-selected={row.id === selectedId()}
                    aria-expanded={row.expandable ? row.expanded : undefined}
                    style={{ 'padding-left': `${row.depth * 12 + 2}px` }}
                    onClick={() => select(row.node)}
                  >
                    <button
                      type="button"
                      class="inspector-twisty"
                      aria-label={row.expanded ? 'Collapse' : 'Expand'}
                      tabIndex={-1}
                      disabled={!row.expandable}
                      onClick={(event) => {
                        event.stopPropagation()
                        toggle(row.id, row.expanded)
                      }}
                    >
                      <Show when={row.expandable}>
                        <Show when={row.expanded} fallback={<ChevronRightIcon />}>
                          <ChevronDownIcon />
                        </Show>
                      </Show>
                    </button>
                    <span class="inspector-name">{safe(() => adapter.name(row.node), '?')}</span>
                    <Show when={safe(() => adapter.key?.(row.node), undefined) != null}>
                      <span class="inspector-key-badge">
                        key={String(safe(() => adapter.key?.(row.node), ''))}
                      </span>
                    </Show>
                    <For
                      each={safe(() => adapter.badges?.(row.node) ?? [], [] as readonly string[])}
                    >
                      {(badge) => <span class="inspector-badge">{badge}</span>}
                    </For>
                  </li>
                )}
              </For>
            </ol>
          }
          second={
            <div class="inspector-detail">
              <Show
                when={selected()}
                keyed
                fallback={
                  <div class="inspector-note">
                    Select a component, or tap the pick button and then the page.
                  </div>
                }
              >
                {(node) => (
                  <>
                    <div class="inspector-header">
                      <span class="inspector-title">{safe(() => adapter.name(node), '?')}</span>
                      <Show when={safe(() => adapter.source?.(node), undefined)}>
                        {(source) => <span class="inspector-source">{source()}</span>}
                      </Show>
                      <span class="inspector-actions">
                        <Show when={elementsOf(node).length}>
                          <button
                            type="button"
                            class="button"
                            onClick={() => void showInElements(node)}
                          >
                            Elements
                          </button>
                        </Show>
                        <button type="button" class="button" onClick={() => log(node)}>
                          Log
                        </button>
                      </span>
                    </div>
                    <Index
                      each={
                        (version(),
                        safe(() => adapter.sections(node), [] as readonly InspectorSection[]))
                      }
                    >
                      {(section) => <SectionView section={section()} version={version()} />}
                    </Index>
                  </>
                )}
              </Show>
            </div>
          }
        />
      </Show>
    </div>
  )
}
