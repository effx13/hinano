import { copyText } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { CopyIcon, RefreshIcon } from '@hinano/ui/icons'
import { EmptyState, Tabs } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarCheckbox } from '@hinano/ui/toolbar'
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js'
import { collectOutline } from './outline'
import type { OutlineItem } from './outline'
import { createTabOrderOverlay } from './overlay'
import { bringIntoView, createPageElements } from './page'
import { arrange, countNodes, IMPACTS, reportOf, standardOf } from './results'
import type { Audit, AuditNode, AuditRule, Impact } from './results'

const PAGE_SIZE = 25

type View = 'issues' | 'review' | 'outline'

interface Actions {
  isSelected(element: Element | undefined): boolean
  isGone(element: Element | undefined): boolean
  select(element: Element | undefined): void
  reveal(element: Element | undefined): void
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function NodeRow(props: { node: AuditNode; actions: Actions }) {
  const { node, actions } = props
  const gone = () => actions.isGone(node.element)
  return (
    <li class="a11y-node" classList={{ 'a11y-gone': gone() }}>
      <button
        type="button"
        class="a11y-node-main"
        aria-pressed={actions.isSelected(node.element)}
        onClick={() => actions.select(node.element)}
      >
        <span class="a11y-selector">{node.selector}</span>
        <code class="a11y-html">{node.html}</code>
      </button>
      <div class="a11y-node-foot">
        <p class="a11y-fix">{node.summary}</p>
        <Show when={!gone()} fallback={<span class="muted">No longer in the page</span>}>
          <button
            type="button"
            class="button"
            aria-label={`Reveal ${node.selector} in Elements`}
            onClick={() => actions.reveal(node.element)}
          >
            Reveal
          </button>
        </Show>
      </div>
    </li>
  )
}

function RuleRow(props: { rule: AuditRule; actions: Actions }) {
  const { rule } = props
  const [open, setOpen] = createSignal(false)
  const [limit, setLimit] = createSignal(PAGE_SIZE)
  const rest = () => rule.nodes.length - limit()
  return (
    <li class="a11y-rule">
      <button
        type="button"
        class="a11y-rule-head"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <span class="a11y-rule-text">
          <Show when={rule.impact}>
            <span class={`a11y-impact a11y-${rule.impact}`}>{rule.impact}</span>
          </Show>
          <span>{rule.help}</span>
        </span>
        <span class="a11y-count">{rule.nodes.length}</span>
      </button>
      <Show when={open()}>
        <div class="a11y-rule-body">
          <p>{rule.description}</p>
          <p class="a11y-source">
            <span class="muted">
              {rule.id} · {standardOf(rule)}
            </span>
            <a
              class="a11y-link"
              href={rule.helpUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Learn more about ${rule.id}`}
            >
              Learn more
            </a>
          </p>
        </div>
        <ul>
          <For each={rule.nodes.slice(0, limit())}>
            {(node) => <NodeRow node={node} actions={props.actions} />}
          </For>
        </ul>
        <Show when={rest() > 0}>
          <button
            type="button"
            class="button a11y-more"
            onClick={() => setLimit(limit() + PAGE_SIZE)}
          >
            Show {Math.min(rest(), PAGE_SIZE)} of {rest()} more
          </button>
        </Show>
      </Show>
    </li>
  )
}

interface EntryProps {
  element: Element
  type: string
  name: string
  problem: string
  depth: number
  actions: Actions
}

function Entry(props: EntryProps) {
  const { element, type, name, problem, depth, actions } = props
  return (
    <li>
      <button
        type="button"
        class={`a11y-outline-row a11y-depth-${Math.min(5, depth)}`}
        classList={{ 'a11y-gone': actions.isGone(element) }}
        aria-pressed={actions.isSelected(element)}
        onClick={() => actions.select(element)}
      >
        <span class="a11y-type">{type}</span>
        <span class="a11y-name">{name}</span>
        <Show when={problem}>
          <span class="a11y-problem">{problem}</span>
        </Show>
      </button>
    </li>
  )
}

/** The Accessibility panel. */
export function AccessibilityPanel(props: { context: PluginContext; scan: () => Promise<Audit> }) {
  const { context } = props
  const page = createPageElements(context)
  let panel!: HTMLDivElement

  const [audit, setAudit] = createSignal<Audit>()
  const [error, setError] = createSignal('')
  const [scanning, setScanning] = createSignal(false)
  const [view, setView] = createSignal<View>('issues')
  const [impact, setImpact] = createSignal<Impact>()
  const [best, setBest] = createSignal(context.storage.get('bestPractices', true))
  const [selected, setSelected] = createSignal<Element>()
  const [gone, setGone] = createSignal<ReadonlySet<Element>>(new Set<Element>())
  const [message, setMessage] = createSignal('')
  const [outline, setOutline] = createSignal<OutlineItem[]>([])
  const [showOrder, setShowOrder] = createSignal(false)
  const [stops, setStops] = createSignal(0)

  const violations = createMemo(() => arrange(audit()?.violations ?? [], best()))
  const incomplete = createMemo(() => arrange(audit()?.incomplete ?? [], best()))
  const total = createMemo(() => countNodes(violations()))
  const reviews = createMemo(() => countNodes(incomplete()))
  const shown = createMemo(() =>
    violations().filter((rule) => !impact() || rule.impact === impact()),
  )
  const outlineOf = (kind: OutlineItem['kind']) => outline().filter((item) => item.kind === kind)

  createEffect(() => context.ui.setBadge(total() || undefined))
  onCleanup(() => context.ui.setBadge())

  const overlay = createTabOrderOverlay(document, setStops)
  onCleanup(overlay.dispose)

  let disposed = false
  onCleanup(() => {
    disposed = true
    void page.highlight(undefined)
  })

  const run = async () => {
    if (scanning()) return
    batch(() => {
      setScanning(true)
      setError('')
      setMessage('')
    })
    // Lets "Scanning…" paint before axe-core blocks the main thread.
    await new Promise((resolve) => setTimeout(resolve, 50))
    if (disposed) return
    try {
      const result = await props.scan()
      if (disposed) return
      batch(() => {
        setAudit(result)
        setSelected(undefined)
        setGone(new Set<Element>())
        setOutline(collectOutline(document))
      })
      void page.highlight(undefined)
    } catch (reason) {
      if (!disposed) setError((reason instanceof Error && reason.message) || String(reason))
    } finally {
      if (!disposed) setScanning(false)
    }
  }

  const alive = (element: Element | undefined): element is Element => {
    if (element?.isConnected) return true
    if (element) setGone((previous) => new Set(previous).add(element))
    setMessage('The element is no longer in the page')
    return false
  }

  const actions: Actions = {
    isSelected: (element) => !!element && selected() === element,
    isGone: (element) => !element || gone().has(element),
    select(element) {
      setMessage('')
      if (selected() === element || !alive(element)) {
        setSelected(undefined)
        void page.highlight(undefined)
        return
      }
      setSelected(element)
      bringIntoView(element, panel.getBoundingClientRect().top)
      void page.highlight(element)
    },
    reveal(element) {
      setMessage('')
      if (!alive(element)) return
      page.reveal(element).catch((reason: unknown) => {
        setMessage((reason as Error)?.message || 'Could not reveal the element')
      })
    },
  }

  const copy = async () => {
    const report = reportOf(location.href, violations(), incomplete())
    setMessage((await copyText(report, context.ui.root)) ? 'Report copied' : 'Copy failed')
  }

  const changeView = (id: string) => {
    setView(id as View)
    setMessage('')
    if (id === 'outline') setOutline(collectOutline(document))
  }

  onCleanup(
    context.ui.onVisibilityChange((active) => {
      const element = selected()
      if (element) void page.highlight(active && element.isConnected ? element : undefined)
    }),
  )

  const start = () => void run()
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true })
    onCleanup(() => document.removeEventListener('DOMContentLoaded', start))
  } else start()

  const status = () => {
    if (scanning()) return 'Scanning…'
    if (message()) return message()
    if (error() && audit()) return `Scan failed: ${error()}`
    return audit() ? plural(total(), 'issue') : ''
  }

  const tabs = createMemo(() => [
    { id: 'issues', label: 'Issues', badge: total() || undefined },
    { id: 'review', label: 'Needs review', badge: reviews() || undefined },
    { id: 'outline', label: 'Outline' },
  ])

  const Rules = (list: { items: AuditRule[]; empty: string; description?: string }) => (
    <Show
      when={list.items.length}
      fallback={<EmptyState title={list.empty} description={list.description} />}
    >
      <ul>
        <For each={list.items}>{(rule) => <RuleRow rule={rule} actions={actions} />}</For>
      </ul>
    </Show>
  )

  const Failure = () => (
    <Show when={error() && !scanning()} fallback={<EmptyState title="Scanning the page…" />}>
      <EmptyState title="Scan failed" description={error()}>
        <button type="button" class="button" onClick={start}>
          Try again
        </button>
      </EmptyState>
    </Show>
  )

  const Issues = () => (
    <>
      <Show when={total()}>
        <div class="a11y-filters" role="group" aria-label="Filter by impact">
          <button
            type="button"
            class="a11y-filter"
            aria-pressed={!impact()}
            onClick={() => setImpact(undefined)}
          >
            All {total()}
          </button>
          <For each={IMPACTS}>
            {(item) => (
              <button
                type="button"
                class="a11y-filter"
                aria-pressed={impact() === item}
                onClick={() => setImpact(impact() === item ? undefined : item)}
              >
                <span class={`a11y-impact a11y-${item}`}>{item}</span>{' '}
                {countNodes(violations(), item)}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Rules
        items={shown()}
        empty={impact() && total() ? `No ${impact()} issues` : 'No issues found'}
        description={total() ? undefined : `${plural(audit()?.passed ?? 0, 'rule')} passed`}
      />
    </>
  )

  const OutlineList = (list: { title: string; kind: OutlineItem['kind']; empty: string }) => (
    <>
      <h2 class="a11y-title">{list.title}</h2>
      <Show
        when={outlineOf(list.kind).length}
        fallback={<p class="a11y-none muted">{list.empty}</p>}
      >
        <ul>
          <For each={outlineOf(list.kind)}>
            {(item) => (
              <Entry
                {...item}
                depth={item.kind === 'heading' ? item.depth - 1 : item.depth}
                actions={actions}
              />
            )}
          </For>
        </ul>
      </Show>
    </>
  )

  const Outline = () => (
    <>
      <div class="a11y-order">
        <label class="a11y-check">
          <input
            type="checkbox"
            checked={showOrder()}
            onChange={(event) => {
              setShowOrder(event.currentTarget.checked)
              overlay.toggle(event.currentTarget.checked)
            }}
          />
          <span>Show tab order on the page</span>
        </label>
        <Show when={showOrder()}>
          <span class="muted">{plural(stops(), 'tab stop')}</span>
        </Show>
      </div>
      <OutlineList title="Headings" kind="heading" empty="No headings" />
      <OutlineList title="Landmarks" kind="landmark" empty="No landmarks" />
      <Show when={audit()}>
        <h2 class="a11y-title">Tab order</h2>
        <Show
          when={audit()!.tabStops.length}
          fallback={<p class="a11y-none muted">No tab stops</p>}
        >
          <ol>
            <For each={audit()!.tabStops}>
              {({ element, role, name }, index) => (
                <Entry
                  element={element}
                  type={`${index() + 1} ${role}`}
                  name={name}
                  problem={name || /^(?:audio|video)$/.test(role) ? '' : 'No accessible name'}
                  depth={0}
                  actions={actions}
                />
              )}
            </For>
          </ol>
        </Show>
      </Show>
    </>
  )

  return (
    <div class="a11y" ref={panel}>
      <Toolbar>
        <ToolbarButton label="Run scan" disabled={scanning()} onClick={start}>
          <RefreshIcon />
        </ToolbarButton>
        <ToolbarButton label="Copy report" disabled={!audit()} onClick={() => void copy()}>
          <CopyIcon />
        </ToolbarButton>
        <ToolbarCheckbox
          checked={best()}
          onChange={(checked) => {
            setBest(checked)
            context.storage.set('bestPractices', checked)
          }}
        >
          Best practices
        </ToolbarCheckbox>
        <span class="a11y-status muted" role="status">
          {status()}
        </span>
      </Toolbar>
      <Tabs tabs={tabs()} active={view()} onChange={changeView} />
      <div class="a11y-scroll" tabindex="0" role="region" aria-label="Accessibility results">
        <Switch>
          <Match when={view() === 'outline'}>
            <Outline />
          </Match>
          <Match when={!audit()}>
            <Failure />
          </Match>
          <Match when={view() === 'issues'}>
            <Issues />
          </Match>
          <Match when={view() === 'review'}>
            <Rules items={incomplete()} empty="Nothing to review" />
          </Match>
        </Switch>
      </div>
    </div>
  )
}
