import { createSignal, For, Match, Show, Switch } from 'solid-js'

export interface JsonTreeProps {
  value: unknown
  /** Property name shown before the value. */
  name?: string
  /** How many levels start expanded. */
  expandDepth?: number
}

const MAX_CHILDREN = 500

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return typeof value === 'object' && value !== null
}

function summary(value: Record<string, unknown> | unknown[]): string {
  if (Array.isArray(value)) return `Array(${value.length})`
  const keys = Object.keys(value)
  const preview = keys.slice(0, 3).join(', ')
  return `{${preview}${keys.length > 3 ? ', …' : ''}}`
}

function Leaf(props: { value: unknown }) {
  return (
    <Switch fallback={<span class="v-null">{String(props.value)}</span>}>
      <Match when={typeof props.value === 'string'}>
        <span class="v-string">{JSON.stringify(props.value)}</span>
      </Match>
      <Match when={typeof props.value === 'number' || typeof props.value === 'bigint'}>
        <span class="v-number">{String(props.value)}</span>
      </Match>
      <Match when={typeof props.value === 'boolean'}>
        <span class="v-boolean">{String(props.value)}</span>
      </Match>
    </Switch>
  )
}

/**
 * Expandable view of plain data, such as a parsed JSON response or a store
 * snapshot. Use `ObjectTree` from `@noah/ui/remote-object` for live page objects.
 */
export function JsonTree(props: JsonTreeProps) {
  const depth = () => props.expandDepth ?? 1
  const [open, setOpen] = createSignal(depth() > 0)

  const entries = () => {
    const value = props.value as Record<string, unknown> | unknown[]
    const pairs = Array.isArray(value)
      ? value.map((item, index) => [String(index), item] as const)
      : Object.entries(value)
    return pairs.slice(0, MAX_CHILDREN)
  }

  return (
    <span class="tree">
      <Show
        when={isContainer(props.value)}
        fallback={
          <>
            <Show when={props.name !== undefined}>
              <span class="p-name">{props.name}</span>:{' '}
            </Show>
            <Leaf value={props.value} />
          </>
        }
      >
        <span
          class="tree-label expandable"
          classList={{ open: open() }}
          onClick={() => setOpen(!open())}
        >
          <Show when={props.name !== undefined}>
            <span class="p-name">{props.name}</span>:{' '}
          </Show>
          <span class="v-object">{summary(props.value as Record<string, unknown>)}</span>
        </span>
        <Show when={open()}>
          <div class="tree-children">
            <For each={entries()}>
              {([key, item]) => (
                <div class="tree-row">
                  <JsonTree name={key} value={item} expandDepth={depth() - 1} />
                </div>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </span>
  )
}
