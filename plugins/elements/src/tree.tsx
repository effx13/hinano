import { createEffect, createMemo, For, Match, onCleanup, Show, Switch } from 'solid-js'
import type { NodeId } from '@hinano/protocol'
import type { DomModel, ModelNode } from './model'

const MAX_VALUE = 120
const MAX_TEXT = 300
const LONG_PRESS = 450
const MOVE_SLOP = 8
const INDENT = 14

export interface TreeHandlers {
  /** Opens the action sheet for a node. */
  onActions(id: NodeId): void
  onEditAttribute(id: NodeId, name: string): void
  onEditText(id: NodeId): void
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function pairs(attributes: string[]): Array<[string, string]> {
  const result: Array<[string, string]> = []
  for (let index = 0; index < attributes.length; index += 2) {
    result.push([attributes[index]!, attributes[index + 1] ?? ''])
  }
  return result
}

/** Short label for a node, such as `div#app.main`, used in breadcrumbs and titles. */
export function nodeLabel(node: ModelNode): string {
  if (node.nodeType === 3) return '#text'
  if (node.nodeType === 8) return '#comment'
  if (node.nodeType === 9) return '#document'
  if (node.nodeType === 11) return '#shadow-root'
  let label = node.localName
  const attributes = pairs(node.attributes())
  const id = attributes.find(([name]) => name === 'id')?.[1]
  const classes = attributes.find(([name]) => name === 'class')?.[1]?.trim()
  if (id) label += `#${id}`
  if (classes) label += `.${classes.split(/\s+/).join('.')}`
  return label
}

function children(model: DomModel, node: ModelNode): ModelNode[] {
  const ids = [...node.extras, ...(node.children() ?? [])]
  return ids.map((id) => model.get(id)).filter((child): child is ModelNode => !!child)
}

function isInline(model: DomModel, node: ModelNode): boolean {
  const list = node.children()
  if (node.nodeType !== 1 || node.extras.length || node.count() !== 1 || list?.length !== 1) {
    return false
  }
  return model.get(list[0])?.nodeType === 3
}

// Long press opens the action sheet on touch, where there is no hover or right click.
function longPress(element: HTMLElement, onPress: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let origin: { x: number; y: number } | undefined
  let fired = false

  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  const down = (event: PointerEvent) => {
    if (event.button > 0) return
    fired = false
    origin = { x: event.clientX, y: event.clientY }
    cancel()
    timer = setTimeout(() => {
      fired = true
      onPress()
    }, LONG_PRESS)
  }
  const move = (event: PointerEvent) => {
    if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > MOVE_SLOP) {
      cancel()
    }
  }
  const click = (event: MouseEvent) => {
    if (!fired) return
    fired = false
    event.stopPropagation()
    event.preventDefault()
  }
  // Without this the tap's synthetic click lands on the sheet that just opened.
  const touchEnd = (event: TouchEvent) => {
    cancel()
    if (fired && event.cancelable) event.preventDefault()
  }
  const menu = (event: Event) => {
    event.preventDefault()
    cancel()
    if (!fired) onPress()
    fired = true
  }

  element.addEventListener('pointerdown', down)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', cancel)
  element.addEventListener('pointercancel', cancel)
  element.addEventListener('touchend', touchEnd)
  element.addEventListener('click', click, true)
  element.addEventListener('contextmenu', menu)
  onCleanup(() => {
    cancel()
    element.removeEventListener('pointerdown', down)
    element.removeEventListener('pointermove', move)
    element.removeEventListener('pointerup', cancel)
    element.removeEventListener('pointercancel', cancel)
    element.removeEventListener('touchend', touchEnd)
    element.removeEventListener('click', click, true)
    element.removeEventListener('contextmenu', menu)
  })
}

function indent(depth: number) {
  return { 'padding-left': `${depth * INDENT + 18}px` }
}

function OpenTag(props: {
  node: ModelNode
  selected: boolean
  onAttribute: (name: string) => void
}) {
  return (
    <>
      <span class="el-tag">
        {'<'}
        <span class="el-tag-name">{props.node.localName}</span>
      </span>
      <For each={pairs(props.node.attributes())}>
        {([name, value]) => (
          <>
            {' '}
            <span
              class="el-attr"
              onClick={(event) => {
                if (!props.selected) return
                event.stopPropagation()
                props.onAttribute(name)
              }}
            >
              <span class="el-attr-name">{name}</span>
              <Show when={value !== ''}>
                {'="'}
                <span class="el-attr-value">{clip(value, MAX_VALUE)}</span>
                {'"'}
              </Show>
            </span>
          </>
        )}
      </For>
      <span class="el-tag">{'>'}</span>
    </>
  )
}

function CloseTag(props: { name: string }) {
  return (
    <span class="el-tag">
      {'</'}
      <span class="el-tag-name">{props.name}</span>
      {'>'}
    </span>
  )
}

function TreeNode(props: {
  model: DomModel
  node: ModelNode
  depth: number
  handlers: TreeHandlers
}) {
  const node = props.node
  const model = props.model
  const selected = () => model.selected() === node.id
  const inline = createMemo(() => isInline(model, node))
  const expandable = () => !inline() && (node.count() > 0 || node.extras.length > 0)
  const open = () => expandable() && node.expanded()
  const list = createMemo(() => (open() ? children(model, node) : []))
  const hidden = () => Math.max(0, node.count() - (node.children()?.length ?? 0))
  const toggle = () => model.expand(node.id, !node.expanded())

  const tap = () => {
    if (selected() && node.nodeType === 3) props.handlers.onEditText(node.id)
    else if (selected() && expandable()) toggle()
    else model.select(node.id)
  }

  const inlineText = () => {
    if (!inline()) return ''
    return clip(model.get(node.children()![0])?.value() ?? '', MAX_TEXT)
  }

  return (
    <>
      <div
        class="el-row"
        classList={{ selected: selected() }}
        style={indent(props.depth)}
        data-node={node.id}
        role="treeitem"
        aria-selected={selected()}
        aria-expanded={expandable() ? open() : undefined}
        ref={(element) => longPress(element, () => props.handlers.onActions(node.id))}
        onClick={tap}
      >
        <Show when={expandable()}>
          <button
            type="button"
            class="el-twisty"
            classList={{ open: open() }}
            aria-label={open() ? 'Collapse' : 'Expand'}
            onClick={(event) => {
              event.stopPropagation()
              toggle()
            }}
          />
        </Show>
        <Switch fallback={<span class="el-muted">{node.nodeName}</span>}>
          <Match when={node.nodeType === 1}>
            <OpenTag
              node={node}
              selected={selected()}
              onAttribute={(name) => props.handlers.onEditAttribute(node.id, name)}
            />
            <Show when={inline()}>
              <span class="el-text">{inlineText()}</span>
              <CloseTag name={node.localName} />
            </Show>
            <Show when={expandable() && !open()}>
              <span class="el-ellipsis">…</span>
              <CloseTag name={node.localName} />
            </Show>
            <Show when={!expandable() && !inline() && node.count() === 0}>
              <CloseTag name={node.localName} />
            </Show>
          </Match>
          <Match when={node.nodeType === 3}>
            <span class="el-text">"{clip(node.value(), MAX_TEXT)}"</span>
          </Match>
          <Match when={node.nodeType === 8}>
            <span class="el-comment">{`<!--${clip(node.value(), MAX_TEXT)}-->`}</span>
          </Match>
          <Match when={node.nodeType === 10}>
            <span class="el-muted">{`<!DOCTYPE ${node.nodeName}>`}</span>
          </Match>
          <Match when={node.nodeType === 11}>
            <span class="el-muted">#shadow-root ({node.shadowRootType ?? 'open'})</span>
          </Match>
        </Switch>
      </div>
      <Show when={open()}>
        <For each={list()}>
          {(child) => (
            <TreeNode
              model={model}
              node={child}
              depth={props.depth + 1}
              handlers={props.handlers}
            />
          )}
        </For>
        <Show when={hidden() > 0 && node.children()}>
          <button
            type="button"
            class="el-row el-more"
            style={indent(props.depth + 1)}
            onClick={() => model.loadMore(node.id)}
          >
            … {hidden()} more
          </button>
        </Show>
        <Show when={node.nodeType === 1}>
          <div
            class="el-row el-close"
            style={indent(props.depth)}
            onClick={() => model.select(node.id)}
          >
            <CloseTag name={node.localName} />
          </div>
        </Show>
      </Show>
    </>
  )
}

/** Collapsible DOM tree. Rows load their children on first expand. */
export function Tree(props: { model: DomModel; handlers: TreeHandlers }) {
  let container!: HTMLDivElement
  const model = props.model
  const top = createMemo(() => {
    const root = model.get(model.root())
    return root ? children(model, root) : []
  })

  createEffect(() => {
    const target = model.scrollTarget()
    if (target === undefined) return
    requestAnimationFrame(() => {
      const row = container.querySelector<HTMLElement>(`[data-node="${target}"]`)
      if (!row) return
      const box = container.getBoundingClientRect()
      const rect = row.getBoundingClientRect()
      const ratio = container.offsetHeight / box.height
      if (rect.top < box.top || rect.bottom > box.bottom) {
        container.scrollTop += (rect.top - box.top) * ratio - container.clientHeight / 2
      }
      if (rect.left < box.left || rect.left > box.right - 40) {
        container.scrollLeft += (rect.left - box.left) * ratio - 24
      }
      model.setScrollTarget(undefined)
    })
  })

  return (
    <div class="el-tree" role="tree" ref={container}>
      <div class="el-tree-inner">
        <For each={top()}>
          {(node) => <TreeNode model={model} node={node} depth={0} handlers={props.handlers} />}
        </For>
      </div>
    </div>
  )
}
