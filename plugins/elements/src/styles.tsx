import type { CSSProperty, CSSRuleMatch, NodeId, Session } from '@hinano/protocol'
import { createEffect, createSignal, For, on, onMount, Show } from 'solid-js'
import { findWinners, isInherited, isOverridden, isValid, longhandsOf } from './cascade'
import type { Block } from './cascade'
import { errorText } from './model'
import type { DomModel } from './model'
import type { InheritedStyles, MatchedStyles } from './protocol'
import { nodeLabel } from './tree'

const MAX_PROPERTIES = 50

interface StyleBlock extends Block {
  key: string
  nodeId: NodeId
  rule?: CSSRuleMatch
  /** Whether the block is the first one of its node or pseudo-element. */
  first: boolean
}

export interface PaneProps {
  session: Session
  model: DomModel
  nodeId: NodeId
  revision: number
}

/** The style blocks that apply to a node, and the declarations that win. */
export async function loadStyles({ session, nodeId }: PaneProps) {
  const result: MatchedStyles = await session.send('CSS.getMatchedStylesForNode', { nodeId })
  const blocks: StyleBlock[] = []
  const nodes: InheritedStyles[] = [{ ...result, nodeId }, ...(result.inherited ?? [])]

  nodes.forEach(({ nodeId: owner, inlineStyle, matchedCSSRules }, level) => {
    let last = level ? undefined : ''
    const add = (properties: CSSProperty[], rule?: CSSRuleMatch) => {
      if (level && (rule?.pseudoType || !properties.some(({ name }) => isInherited(name)))) return
      const pseudo = rule?.pseudoType ?? ''
      blocks.push({
        key: `${owner} ${blocks.length}`,
        nodeId: owner,
        properties,
        rule,
        level,
        layer: rule && (rule.layer ?? 0),
        pseudo,
        first: pseudo !== last,
      })
      last = pseudo
    }
    if (inlineStyle) add(inlineStyle)
    matchedCSSRules
      .slice()
      .sort((a, b) => (a.pseudoType ?? '').localeCompare(b.pseudoType ?? ''))
      .forEach((rule) => add(rule.properties, rule))
  })
  return { blocks, winners: findWinners(blocks, longhandsOf) }
}

function declaration({ name, value, important }: CSSProperty): string {
  return `${name}: ${value}${important ? ' !important' : ''}`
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

function isColor(value: string): boolean {
  return (
    !/var\(|^(inherit|initial|unset|revert.*|currentcolor)$/i.test(value) &&
    !!globalThis.CSS?.supports?.('color', value)
  )
}

/** A declaration's value, with a swatch when it is a color. */
export function Value(props: { property: CSSProperty }) {
  return (
    <>
      <span class="el-prop-name">{props.property.name}</span>:{' '}
      <Show when={isColor(props.property.value)}>
        <span class="el-swatch" style={{ background: props.property.value }} />
      </Show>
      {props.property.value}
      <Show when={props.property.important}> !important</Show>
    </>
  )
}

function PropertyInput(props: { value: string; onDone(text?: string): void }) {
  let input!: HTMLInputElement
  let done = false
  const finish = (text?: string) => {
    if (done) return
    done = true
    props.onDone(text === props.value ? undefined : text)
  }
  onMount(() => {
    input.focus()
    input.setSelectionRange(props.value.indexOf(':') + 2, props.value.length)
  })

  return (
    <input
      ref={input}
      class="filter el-prop-input"
      aria-label="CSS declaration"
      autocapitalize="off"
      autocomplete="off"
      spellcheck={false}
      enterkeyhint="done"
      value={props.value}
      onBlur={() => finish(input.value)}
      onKeyDown={(event) => {
        if (event.isComposing) return
        if (event.key === 'Enter') finish(input.value)
        else if (event.key === 'Escape') finish()
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}

export function Styles(props: PaneProps) {
  const [styles, setStyles] = createSignal<Awaited<ReturnType<typeof loadStyles>>>()
  const [error, setError] = createSignal<string>()
  const [editing, setEditing] = createSignal<string>()

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action()
      setError(undefined)
    } catch (reason) {
      setError(errorText(reason))
    }
  }
  const load = () => attempt(async () => setStyles(await loadStyles(props)))
  // A reload would replace the input being typed in.
  createEffect(
    on(
      () => [props.nodeId, props.revision, editing()],
      () => void (editing() ?? load()),
    ),
  )

  const save = (block: StyleBlock, index: number, line: string) => {
    const lines = block.properties.map((property) =>
      property.disabled ? `/* ${declaration(property)} */` : declaration(property),
    )
    lines[index] = line
    const text = lines.filter(Boolean).join(';\n')
    const style = block.rule?.style
    void attempt(async () => {
      if (style) await props.session.send('CSS.setStyleTexts', { edits: [{ ...style, text }] })
      else await props.session.send('CSS.setInlineStyle', { nodeId: block.nodeId, text })
      await load()
      // A rule can resize the node without the overlay noticing.
      await props.session.send('Overlay.highlightNode', { nodeId: props.nodeId })
    })
  }

  return (
    <div class="el-styles">
      <Show when={error()}>
        <div class="v-error el-pad">{error()}</div>
      </Show>
      <For each={styles()?.blocks}>
        {(block) => {
          const visible = block.properties
            .map((property, index) => ({ property, index }))
            .filter(({ property }) => !block.level || isInherited(property.name))
          const [open, setOpen] = createSignal(visible.length <= MAX_PROPERTIES)
          const selector =
            block.rule?.selector ?? (block.level ? 'style attribute' : 'element.style')
          const edit = (index: number) => (
            <PropertyInput
              value={block.properties[index] ? declaration(block.properties[index]) : ''}
              onDone={(text) => {
                setEditing(undefined)
                if (text !== undefined) save(block, index, text.trim())
              }}
            />
          )
          const end = block.properties.length

          return (
            <>
              <Show when={block.first}>
                <div class="el-heading">
                  <Show
                    when={block.level}
                    fallback={block.pseudo && `Pseudo ::${block.pseudo} element`}
                  >
                    Inherited from{' '}
                    <button
                      type="button"
                      class="el-prop el-prop-name"
                      onClick={() => props.model.reveal(block.nodeId)}
                    >
                      {nodeLabel(props.model.get(block.nodeId)!)}
                    </button>
                  </Show>
                </div>
              </Show>
              <div class="el-rule">
                <For each={block.rule?.groups}>
                  {(group) => <div class="el-muted">{group}</div>}
                </For>
                <div class="el-rule-head">
                  <span>
                    {selector} {'{'}
                  </span>
                  <Show when={block.rule}>
                    <span class="el-source">{sourceName(block.rule!.styleSheetUrl)}</span>
                  </Show>
                </div>
                <For each={open() ? visible : visible.slice(0, MAX_PROPERTIES)}>
                  {({ property, index }) => {
                    const key = `${block.key} ${index}`
                    const valid = isValid(property)
                    return (
                      <div
                        class="el-decl"
                        classList={{
                          overridden:
                            property.disabled ||
                            !valid ||
                            isOverridden(styles()!.winners, block, property),
                        }}
                      >
                        <Show when={editing() !== key} fallback={edit(index)}>
                          <label class="el-toggle">
                            <input
                              type="checkbox"
                              aria-label={property.name}
                              disabled={!property.value}
                              checked={!property.disabled}
                              onChange={() =>
                                save(
                                  block,
                                  index,
                                  property.disabled
                                    ? declaration(property)
                                    : `/* ${declaration(property)} */`,
                                )
                              }
                            />
                          </label>
                          <button type="button" class="el-prop" onClick={() => setEditing(key)}>
                            <Value property={property} />;<Show when={!valid}> ⚠ Invalid</Show>
                          </button>
                        </Show>
                      </div>
                    )
                  }}
                </For>
                <Show when={!open()}>
                  <button type="button" class="button" onClick={() => setOpen(true)}>
                    Show all properties ({visible.length - MAX_PROPERTIES} more)
                  </button>
                </Show>
                <Show when={editing() === `${block.key} ${end}`}>
                  <div class="el-decl">{edit(end)}</div>
                </Show>
                <button
                  type="button"
                  class="el-prop el-add"
                  aria-label={`Add property to ${selector}`}
                  onClick={() => setEditing(`${block.key} ${end}`)}
                >
                  {'}'} <span>+</span>
                </button>
              </div>
            </>
          )
        }}
      </For>
      <Show when={styles()?.blocks.every((block) => !block.rule)}>
        <div class="el-muted el-pad">No matching rules in readable stylesheets.</div>
      </Show>
    </div>
  )
}
