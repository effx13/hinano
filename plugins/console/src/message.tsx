import type { StackTrace } from '@hinano/protocol'
import { For, Match, Show, Switch } from 'solid-js'
import { formatArgs } from './format'
import { Value } from '@hinano/ui/remote-object'
import type { ConsoleEntry } from './store'

function StackView(props: { stack: StackTrace }) {
  return (
    <div class="stack">
      <For each={props.stack.callFrames}>
        {(frame) => (
          <div>
            {'at '}
            {frame.functionName || '(anonymous)'}
            <span class="stack-url">
              {' '}
              ({frame.url}:{frame.lineNumber + 1}:{frame.columnNumber + 1})
            </span>
          </div>
        )}
      </For>
    </div>
  )
}

function FormattedArgs(props: { entry: ConsoleEntry }) {
  return (
    <For each={formatArgs(props.entry.args)}>
      {(part) =>
        part.kind === 'text' ? (
          <span class="v-text" style={part.style}>
            {part.text}
          </span>
        ) : (
          <Value value={part.value} quoted />
        )
      }
    </For>
  )
}

export function ConsoleMessage(props: { entry: ConsoleEntry }) {
  return (
    <div
      class={`message level-${props.entry.level} kind-${props.entry.kind}`}
      style={{ 'padding-left': `${8 + props.entry.depth * 14}px` }}
    >
      <Switch fallback={<FormattedArgs entry={props.entry} />}>
        <Match when={props.entry.kind === 'command'}>
          <span class="v-command">{props.entry.text}</span>
        </Match>
        <Match when={props.entry.kind === 'system'}>
          <span class="v-system">{props.entry.text}</span>
        </Match>
        <Match when={props.entry.kind === 'result'}>
          <For each={props.entry.args}>{(value) => <Value value={value} quoted />}</For>
        </Match>
        <Match when={props.entry.kind === 'exception'}>
          <span class="v-error-label">{props.entry.text} </span>
          <For each={props.entry.args}>{(value) => <Value value={value} quoted />}</For>
        </Match>
      </Switch>
      <Show when={props.entry.type === 'trace' && props.entry.stackTrace}>
        {(stack) => <StackView stack={stack()} />}
      </Show>
    </div>
  )
}
