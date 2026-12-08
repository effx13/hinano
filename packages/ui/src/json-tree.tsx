import { createSignal, For, Match, Show, Switch } from 'solid-js'

/** Props of {@link JsonTree}. */
export interface JsonTreeProps {
  /**
   * Data to show. Objects and arrays become expandable nodes; strings are shown
   * JSON-quoted, numbers, bigints and booleans as-is, and anything else
   * (`null`, `undefined`, functions, symbols) through `String()`.
   */
  value: unknown
  /** Property name shown before the value, followed by a colon. */
  name?: string
  /**
   * How many levels start expanded. `0` starts fully collapsed, `1` shows the
   * top-level entries. It only sets the initial state; after that, each node is
   * toggled by the user.
   *
   * @default 1
   */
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
 * Expandable view of plain, local data, such as a parsed JSON response, a
 * storage value or a store snapshot.
 *
 * Collapsed objects show a short summary such as `{id, name, tags, …}` (first
 * three keys) and arrays show `Array(n)`. Children are rendered only while
 * their parent is open, and at most 500 entries are listed per object or
 * array; the rest are silently left out.
 *
 * @param props - See {@link JsonTreeProps}.
 * @returns An inline tree element.
 *
 * @remarks
 * The value must already live in the devtools: use `ObjectTree` or `Value` from
 * `@hinano/ui/remote-object` for objects that live in the inspected page.
 * Entries are read with `Object.entries`, so `Map`, `Set`, `Date` and class
 * instances without own enumerable properties appear as `{}`. Circular data is
 * fine as long as the user does not expand it forever, since nothing is
 * rendered before a node opens.
 *
 * @example
 * import { JsonTree } from '@hinano/ui/json-tree'
 *
 * <JsonTree value={JSON.parse(responseBody)} expandDepth={2} />
 *
 * @example
 * <JsonTree name="user" value={{ id: 1, roles: ['admin'] }} expandDepth={0} />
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
