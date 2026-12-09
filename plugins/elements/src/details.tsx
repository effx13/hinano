import type { BoxModel, CSSProperty, CSSRuleMatch, NodeId, Session } from '@hinano/protocol'
import { ChevronDownIcon } from '@hinano/ui/icons'
import { EmptyState, Tabs } from '@hinano/ui/layout'
import { createEffect, createMemo, createSignal, For, Match, on, Show, Switch } from 'solid-js'
import type { JSX } from 'solid-js'
import type { DomModel } from './model'

type Tab = 'styles' | 'computed' | 'layout'

const TABS = [
  { id: 'styles', label: 'Styles' },
  { id: 'computed', label: 'Computed' },
  { id: 'layout', label: 'Layout' },
] as const

interface StyleBlock {
  key: string
  selector: string
  source?: string
  media?: string[]
  properties: Array<CSSProperty & { overridden: boolean }>
}

/**
 * Marks declarations that lose the cascade: the first `!important` one wins, otherwise the
 * first one in order (inline style, then rules from most to least specific).
 */
export function markOverridden(blocks: CSSProperty[][]): boolean[][] {
  const winners = new Map<string, { block: number; index: number; important: boolean }>()
  blocks.forEach((properties, block) =>
    properties.forEach((property, index) => {
      const current = winners.get(property.name)
      if (!current || (property.important && !current.important)) {
        winners.set(property.name, { block, index, important: !!property.important })
      }
    }),
  )
  return blocks.map((properties, block) =>
    properties.map((property, index) => {
      const winner = winners.get(property.name)!
      return winner.block !== block || winner.index !== index
    }),
  )
}

function sourceName(url: string | undefined): string {
  if (!url) return '<style>'
  try {
    const path = new URL(url).pathname
    return path.slice(path.lastIndexOf('/') + 1) || url
  } catch {
    return url
  }
}

function toBlocks(inline: CSSProperty[] | undefined, rules: CSSRuleMatch[]): StyleBlock[] {
  const lists = [inline ?? [], ...rules.map((rule) => rule.properties)]
  const overridden = markOverridden(lists)
  const decorate = (properties: CSSProperty[], block: number) =>
    properties.map((property, index) => ({ ...property, overridden: overridden[block]![index]! }))

  return [
    { key: 'inline', selector: 'element.style', properties: decorate(lists[0]!, 0) },
    ...rules.map((rule, index) => ({
      key: `rule-${index}`,
      selector: rule.selector,
      source: sourceName(rule.styleSheetUrl),
      media: rule.media,
      properties: decorate(rule.properties, index + 1),
    })),
  ]
}

function Declarations(props: { properties: StyleBlock['properties'] }) {
  return (
    <For each={props.properties}>
      {(property) => (
        <div class="el-decl" classList={{ overridden: property.overridden }}>
          <span class="el-prop-name">{property.name}</span>:{' '}
          <span class="el-prop-value">{property.value}</span>
          <Show when={property.important}> !important</Show>;
        </div>
      )}
    </For>
  )
}

function InlineEditor(props: { text: string; onApply(text: string): Promise<void> }) {
  const [value, setValue] = createSignal(props.text)
  const [error, setError] = createSignal<string>()
  createEffect(
    on(
      () => props.text,
      (text) => setValue(text),
    ),
  )

  const apply = async () => {
    if (value() === props.text) return
    try {
      setError(undefined)
      await props.onApply(value())
    } catch (reason) {
      setError(String((reason as Error)?.message ?? reason))
    }
  }

  return (
    <>
      <textarea
        class="el-inline-style"
        aria-label="Inline style"
        placeholder="color: red;"
        autocapitalize="off"
        autocomplete="off"
        spellcheck={false}
        value={value()}
        onInput={(event) => setValue(event.currentTarget.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void apply()
        }}
      />
      <Show when={value() !== props.text}>
        <button type="button" class="button el-apply" onClick={apply}>
          Apply
        </button>
      </Show>
      <Show when={error()}>
        <div class="v-error">{error()}</div>
      </Show>
    </>
  )
}

function Styles(props: { session: Session; nodeId: NodeId; revision: number }) {
  const [blocks, setBlocks] = createSignal<StyleBlock[]>()
  const [error, setError] = createSignal<string>()

  const load = async () => {
    try {
      const result = await props.session.send('CSS.getMatchedStylesForNode', {
        nodeId: props.nodeId,
      })
      setError(undefined)
      setBlocks(toBlocks(result.inlineStyle, result.matchedCSSRules))
    } catch (reason) {
      setError(String((reason as Error)?.message ?? reason))
    }
  }
  createEffect(on(() => [props.nodeId, props.revision], load))

  const inlineText = () =>
    (blocks()?.[0]?.properties ?? [])
      .map(
        (property) =>
          `${property.name}: ${property.value}${property.important ? ' !important' : ''};`,
      )
      .join('\n')

  return (
    <div class="el-styles">
      <Show when={error()}>
        <div class="v-error el-pad">{error()}</div>
      </Show>
      <Show when={blocks()}>
        {(list) => (
          <>
            <div class="el-rule">
              <div class="el-selector">element.style {'{'}</div>
              <InlineEditor
                text={inlineText()}
                onApply={async (text) => {
                  await props.session.send('CSS.setInlineStyle', { nodeId: props.nodeId, text })
                  await load()
                }}
              />
              <div>{'}'}</div>
            </div>
            <For each={list().slice(1)}>
              {(block) => (
                <div class="el-rule">
                  <div class="el-rule-head">
                    <span class="el-selector">
                      {block.selector} {'{'}
                    </span>
                    <span class="el-source">{block.source}</span>
                  </div>
                  <Show when={block.media?.length}>
                    <div class="el-media">@{block.media!.join(' and ')}</div>
                  </Show>
                  <Declarations properties={block.properties} />
                  <div>{'}'}</div>
                </div>
              )}
            </For>
            <Show when={list().length === 1}>
              <div class="el-muted el-pad">No matching rules in readable stylesheets.</div>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}

function Computed(props: { session: Session; nodeId: NodeId; revision: number }) {
  const [properties, setProperties] = createSignal<CSSProperty[]>([])
  const [filter, setFilter] = createSignal('')

  createEffect(
    on(
      () => [props.nodeId, props.revision],
      async () => {
        try {
          const { computedStyle } = await props.session.send('CSS.getComputedStyleForNode', {
            nodeId: props.nodeId,
          })
          setProperties(computedStyle)
        } catch {
          setProperties([])
        }
      },
    ),
  )

  const visible = createMemo(() => {
    const text = filter().toLowerCase()
    return text
      ? properties().filter(
          (property) => property.name.includes(text) || property.value.toLowerCase().includes(text),
        )
      : properties()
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
            <span class="el-prop-name">{property.name}</span>:{' '}
            <span class="el-prop-value">{property.value}</span>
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

function Layout(props: { session: Session; nodeId: NodeId; revision: number }) {
  const [model, setModel] = createSignal<BoxModel>()
  const [error, setError] = createSignal<string>()

  createEffect(
    on(
      () => [props.nodeId, props.revision],
      async () => {
        try {
          const result = await props.session.send('DOM.getBoxModel', { nodeId: props.nodeId })
          setError(undefined)
          setModel(result.model)
        } catch (reason) {
          setModel(undefined)
          setError(String((reason as Error)?.message ?? reason))
        }
      },
    ),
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

/** Styles, computed values and the box model of the selected element. */
export function Details(props: {
  session: Session
  model: DomModel
  collapsed: boolean
  onCollapse: (collapsed: boolean) => void
}) {
  const [tab, setTab] = createSignal<Tab>('styles')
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
            setTab(id as Tab)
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
        <div class="el-details-body">
          <Show when={element()} keyed fallback={<EmptyState title="Select an element" />}>
            {(nodeId) => (
              <Switch>
                <Match when={tab() === 'styles'}>
                  <Styles session={props.session} nodeId={nodeId} revision={revision()} />
                </Match>
                <Match when={tab() === 'computed'}>
                  <Computed session={props.session} nodeId={nodeId} revision={revision()} />
                </Match>
                <Match when={tab() === 'layout'}>
                  <Layout session={props.session} nodeId={nodeId} revision={revision()} />
                </Match>
              </Switch>
            )}
          </Show>
        </div>
      </Show>
    </div>
  )
}
