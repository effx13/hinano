import type { StackTrace } from '@hinano/protocol'
import { createSignal, Show } from 'solid-js'
import { formatArgs } from './format'
import type { Part } from './format'
import { Value } from '@hinano/ui/remote-object'
import { isGroup } from './store'
import type { ConsoleEntry } from './store'

const stackText = (stack: StackTrace) =>
  stack.callFrames
    .map(
      (frame) =>
        `at ${frame.functionName || '(anonymous)'} (${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber + 1})`,
    )
    .join('\n')

export function ConsoleMessage(props: { entry: ConsoleEntry }) {
  const entry = props.entry
  const { kind, args, stackTrace } = entry
  const group = isGroup(entry)
  const className = `message level-${entry.level} kind-${kind}${group ? ' group' : ''}`
  const [open, setOpen] = entry.open
  const [stackOpen, setStackOpen] = createSignal(entry.type === 'trace')
  const parts: Part[] =
    kind === 'log' ? formatArgs(args) : args.map((value) => ({ kind: 'value', value }))
  let indent = 8
  for (let { parent } = entry; parent; parent = parent.parent) indent += 14

  return (
    <div
      class={className}
      style={{ 'padding-left': `${indent}px` }}
      onClick={() => group && setOpen(!open())}
    >
      <Show when={entry.count[0]() > 1}>
        <span class="count">{entry.count[0]()}</span>
      </Show>
      {entry.source && (
        <button
          type="button"
          class="source"
          aria-expanded={stackOpen()}
          onClick={(event) => {
            event.stopPropagation()
            setStackOpen(!stackOpen())
          }}
        >
          {entry.source}
        </button>
      )}
      {group && (
        <button
          type="button"
          class="tree-label expandable"
          classList={{ open: open() }}
          aria-label="Toggle group"
          aria-expanded={open()}
        />
      )}
      {entry.text && <span class={`v-${kind}`}>{entry.text} </span>}
      {parts.map((part) =>
        part.kind === 'text' ? (
          <span style={part.style}>{part.text}</span>
        ) : (
          <Value value={part.value} quoted />
        ),
      )}
      <Show when={stackOpen() && stackTrace}>
        <div class="stack">{stackText(stackTrace!)}</div>
      </Show>
    </div>
  )
}
