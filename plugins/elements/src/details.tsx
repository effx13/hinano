import type { Session } from '@hinano/protocol'
import { ChevronDownIcon } from '@hinano/ui/icons'
import { EmptyState, Tabs } from '@hinano/ui/layout'
import { createEffect, createMemo, createSignal, For, on, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import { errorText } from './model'
import type { DomModel } from './model'
import { Styles, Value } from './styles'
import type { PaneProps } from './styles'

const TABS = [
  { id: 'styles', label: 'Styles' },
  { id: 'computed', label: 'Computed' },
  { id: 'layout', label: 'Layout' },
] as const

function useLoaded<T extends object>(props: PaneProps, load: (props: PaneProps) => Promise<T>) {
  const [value, setValue] = createSignal<T>()
  const [error, setError] = createSignal<string>()
  createEffect(
    on(
      () => [props.nodeId, props.revision],
      async () => {
        try {
          const next = await load(props)
          setValue(() => next)
        } catch (reason) {
          setValue()
          setError(errorText(reason))
        }
      },
    ),
  )
  return [value, error] as const
}

function Computed(props: PaneProps) {
  const [filter, setFilter] = createSignal('')
  const properties = useLoaded(props, async ({ session, nodeId }) => {
    const { computedStyle } = await session.send('CSS.getComputedStyleForNode', { nodeId })
    return computedStyle
  })[0]

  const visible = createMemo(() => {
    const text = filter().toLowerCase()
    return properties()?.filter(
      ({ name, value }) => name.includes(text) || value.toLowerCase().includes(text),
    )
  })

  return (
    <div class="el-computed">
      <input
        class="filter el-computed-filter"
        type="search"
        placeholder="Filter"
        aria-label="Filter computed styles"
        autocapitalize="off"
        spellcheck={false}
        value={filter()}
        onInput={(event) => setFilter(event.currentTarget.value)}
      />
      <For each={visible()}>
        {(property) => (
          <div class="el-decl">
            <Value property={property} />
          </div>
        )}
      </For>
    </div>
  )
}

function round(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? '–' : String(rounded)
}

function edges(outer: number[], inner: number[]) {
  return {
    top: round(inner[1]! - outer[1]!),
    right: round(outer[2]! - inner[2]!),
    bottom: round(outer[5]! - inner[5]!),
    left: round(inner[0]! - outer[0]!),
  }
}

function BoxLayer(props: { name: string; sides: ReturnType<typeof edges>; children: JSX.Element }) {
  return (
    <div class={`el-box el-box-${props.name}`}>
      <span class="el-box-label">{props.name}</span>
      <div class="el-box-top">{props.sides.top}</div>
      <div class="el-box-middle">
        <span class="el-box-side">{props.sides.left}</span>
        {props.children}
        <span class="el-box-side">{props.sides.right}</span>
      </div>
      <div class="el-box-bottom">{props.sides.bottom}</div>
    </div>
  )
}

function Layout(props: PaneProps) {
  const [model, error] = useLoaded(
    props,
    async ({ session, nodeId }) => (await session.send('DOM.getBoxModel', { nodeId })).model,
  )

  return (
    <Show when={model()} fallback={<div class="el-muted el-pad">{error() ?? 'Loading…'}</div>}>
      {(box) => {
        const content = () => box().content
        return (
          <div class="el-boxmodel">
            <BoxLayer name="margin" sides={edges(box().margin, box().border)}>
              <BoxLayer name="border" sides={edges(box().border, box().padding)}>
                <BoxLayer name="padding" sides={edges(box().padding, content())}>
                  <div class="el-box-content">
                    {round(content()[2]! - content()[0]!)} × {round(content()[5]! - content()[1]!)}
                  </div>
                </BoxLayer>
              </BoxLayer>
            </BoxLayer>
          </div>
        )
      }}
    </Show>
  )
}

const PANES = { styles: Styles, computed: Computed, layout: Layout }

/** Styles, computed values and the box model of the selected element. */
export function Details(props: {
  session: Session
  model: DomModel
  collapsed: boolean
  onCollapse: (collapsed: boolean) => void
}) {
  const [tab, setTab] = createSignal<keyof typeof PANES>('styles')
  const element = createMemo(() => {
    const node = props.model.get(props.model.selected())
    return node?.nodeType === 1 ? node.id : undefined
  })

  // Several mutations in a row only trigger one reload.
  const [revision, setRevision] = createSignal(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  createEffect(
    on(props.model.revision, () => {
      clearTimeout(timer)
      timer = setTimeout(() => setRevision((value) => value + 1), 250)
    }),
  )

  return (
    <div class="el-details">
      <div class="el-details-head">
        <Tabs
          tabs={TABS}
          active={tab()}
          onChange={(id) => {
            setTab(id as keyof typeof PANES)
            props.onCollapse(false)
          }}
        />
        <button
          type="button"
          class="icon-button"
          aria-label={props.collapsed ? 'Expand styles' : 'Collapse styles'}
          aria-expanded={!props.collapsed}
          onClick={() => props.onCollapse(!props.collapsed)}
        >
          <ChevronDownIcon />
        </button>
      </div>
      <Show when={!props.collapsed}>
        <div class="el-details-body" tabindex={0}>
          <Show when={element()} keyed fallback={<EmptyState title="Select an element" />}>
            {(nodeId) => (
              <Show when={PANES[tab()]} keyed>
                {(Pane) => (
                  <Pane
                    session={props.session}
                    model={props.model}
                    nodeId={nodeId}
                    revision={revision()}
                  />
                )}
              </Show>
            )}
          </Show>
        </div>
      </Show>
    </div>
  )
}
