import type {
  ObjectPreview,
  PropertyDescriptor,
  PropertyPreview,
  RemoteObject,
  Session,
} from '@hinano/protocol'
import { createContext, createSignal, For, Match, Show, Switch, useContext } from 'solid-js'
import { functionSignature } from './format'

/**
 * Protocol session that {@link ObjectTree} and {@link Value} use to load the
 * properties of page objects (`Runtime.getProperties`). Provide it once around
 * your panel with the session from the plugin context.
 *
 * @remarks
 * Required: an `ObjectTree`, or a `Value` showing an object or function,
 * throws `hinano: missing SessionContext` when it renders without a provider.
 * Primitive values and {@link ValueSummary} work without one.
 *
 * @example
 * import { SessionContext, Value } from '@hinano/ui/remote-object'
 *
 * function ResultsPanel(props: { session: Session; results: RemoteObject[] }) {
 *   return (
 *     <SessionContext.Provider value={props.session}>
 *       <For each={props.results}>{(result) => <Value value={result} />}</For>
 *     </SessionContext.Provider>
 *   )
 * }
 */
export const SessionContext = createContext<Session>()

/**
 * Handler for revealing a DOM node value somewhere else, typically selecting
 * it in the Elements panel. When a handler is provided, node values in
 * {@link ValueSummary}, {@link Value} and {@link ObjectTree} get a small `↗`
 * reveal button that calls it with the node's remote object. The button only
 * appears for nodes that have an `objectId`, and its click does not toggle the
 * surrounding tree.
 *
 * @remarks
 * Leave the provider out when there is nowhere to reveal nodes, for example
 * when the Elements plugin is not installed, and no button is shown.
 *
 * @example
 * import { NodeLinkContext } from '@hinano/ui/remote-object'
 *
 * const reveal = (value: RemoteObject) =>
 *   context.commands.execute('elements.revealObject', value.objectId)
 *
 * <NodeLinkContext.Provider value={reveal}>
 *   <ConsoleMessages />
 * </NodeLinkContext.Provider>
 */
export const NodeLinkContext = createContext<(value: RemoteObject) => void>()

function NodeSummary(props: { value: RemoteObject }) {
  const reveal = useContext(NodeLinkContext)
  return (
    <span class="v-node">
      {props.value.description}
      <Show when={reveal && props.value.objectId}>
        <button
          type="button"
          class="v-node-link"
          aria-label="Reveal in Elements"
          title="Reveal in Elements"
          onClick={(event) => {
            event.stopPropagation()
            reveal!(props.value)
          }}
        >
          ↗
        </button>
      </Show>
    </span>
  )
}

function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('hinano: missing SessionContext')
  return session
}

function isExpandable(value: RemoteObject): boolean {
  return !!value.objectId && (value.type === 'object' || value.type === 'function')
}

function PreviewItem(props: { item: PropertyPreview }) {
  return (
    <Switch fallback={<span class="v-object">{props.item.value}</span>}>
      <Match when={props.item.type === 'string'}>
        <span class="v-string">"{props.item.value}"</span>
      </Match>
      <Match when={props.item.type === 'number' || props.item.type === 'bigint'}>
        <span class="v-number">{props.item.value}</span>
      </Match>
      <Match when={props.item.type === 'boolean'}>
        <span class="v-boolean">{props.item.value}</span>
      </Match>
      <Match when={props.item.type === 'undefined' || props.item.subtype === 'null'}>
        <span class="v-null">{props.item.value}</span>
      </Match>
      <Match when={props.item.type === 'symbol'}>
        <span class="v-symbol">{props.item.value}</span>
      </Match>
      <Match when={props.item.type === 'function'}>
        <span class="v-function">ƒ</span>
      </Match>
      <Match when={props.item.type === 'accessor'}>
        <span class="v-null">(...)</span>
      </Match>
    </Switch>
  )
}

function ObjectPreviewView(props: { preview: ObjectPreview; description?: string }) {
  const isArray = () => props.preview.subtype === 'array' || props.preview.subtype === 'typedarray'
  const prefix = () => {
    const name = props.description ?? ''
    if (isArray()) return name.startsWith('Array(') ? name.slice(5) : name
    return name === 'Object' ? '' : name
  }
  return (
    <span class="preview">
      <Show when={prefix()}>
        <span class="v-class">{prefix()} </span>
      </Show>
      {isArray() ? '[' : '{'}
      <For each={props.preview.properties}>
        {(item, index) => (
          <>
            <Show when={index() > 0}>, </Show>
            <Show when={!isArray() || !/^\d+$/.test(item.name)}>
              <span class="p-name">{item.name}</span>:{' '}
            </Show>
            <PreviewItem item={item} />
          </>
        )}
      </For>
      <Show when={props.preview.overflow}>, …</Show>
      {isArray() ? ']' : '}'}
    </span>
  )
}

/**
 * One-line, non-interactive preview of a remote object, such as
 * `{a: 1, b: "x"}`, `(3) [1, 2, 3]` or `ƒ handler(event)`, the way the console
 * shows collapsed values.
 *
 * Functions show their signature, errors, regular expressions and DOM nodes
 * show their description, and other objects show the property preview the
 * agent generated (`generatePreview`), falling back to the description, such
 * as `Object` or `Map(2)`.
 *
 * @param props.value - Remote object to summarize, usually of type `'object'`
 * or `'function'`. For a complete rendering of any value, including
 * primitives, use {@link Value}.
 * @returns An inline element.
 *
 * @remarks
 * Does not need {@link SessionContext}. DOM nodes get a reveal button when a
 * {@link NodeLinkContext} handler is provided.
 */
export function ValueSummary(props: { value: RemoteObject }) {
  return (
    <Switch fallback={<span class="v-object">{props.value.description}</span>}>
      <Match when={props.value.type === 'function'}>
        <span class="v-function">
          <i>ƒ </i>
          {functionSignature(props.value.description)}
        </span>
      </Match>
      <Match when={props.value.subtype === 'error'}>
        <span class="v-error">{props.value.description}</span>
      </Match>
      <Match when={props.value.subtype === 'node'}>
        <NodeSummary value={props.value} />
      </Match>
      <Match when={props.value.subtype === 'regexp'}>
        <span class="v-regexp">{props.value.description}</span>
      </Match>
      <Match when={props.value.preview}>
        {(preview) => (
          <ObjectPreviewView preview={preview()} description={props.value.description} />
        )}
      </Match>
    </Switch>
  )
}

/**
 * Renders any remote value the way the console does: primitives as colored
 * text, and objects and functions as an expandable {@link ObjectTree}.
 *
 * Use it for evaluation results, log arguments and stored values that came
 * from the page through the protocol.
 *
 * @param props.value - Remote object from the protocol, such as the `result`
 * of `Runtime.evaluate`.
 * @param props.quoted - Show strings JSON-quoted and colored, as inside
 * objects (`"hello"`), instead of as plain text, as for top-level
 * `console.log` arguments (`hello`). Defaults to `false`.
 * @returns An inline element.
 *
 * @remarks
 * Objects and functions need a {@link SessionContext} provider above them and
 * throw without one.
 *
 * @example
 * import { SessionContext, Value } from '@hinano/ui/remote-object'
 *
 * const { result } = await session.send('Runtime.evaluate', {
 *   expression: 'window.location',
 *   generatePreview: true,
 * })
 *
 * <SessionContext.Provider value={session}>
 *   <Value value={result} />
 * </SessionContext.Provider>
 */
export function Value(props: { value: RemoteObject; quoted?: boolean }) {
  return (
    <Switch fallback={<ObjectTree value={props.value} />}>
      <Match when={props.value.type === 'string'}>
        <span class={props.quoted ? 'v-string' : 'v-text'}>
          {props.quoted ? JSON.stringify(props.value.value) : String(props.value.value)}
        </span>
      </Match>
      <Match when={props.value.type === 'number' || props.value.type === 'bigint'}>
        <span class="v-number">{props.value.description ?? String(props.value.value)}</span>
      </Match>
      <Match when={props.value.type === 'boolean'}>
        <span class="v-boolean">{String(props.value.value)}</span>
      </Match>
      <Match when={props.value.type === 'undefined'}>
        <span class="v-null">undefined</span>
      </Match>
      <Match when={props.value.subtype === 'null'}>
        <span class="v-null">null</span>
      </Match>
      <Match when={props.value.type === 'symbol'}>
        <span class="v-symbol">{props.value.description}</span>
      </Match>
    </Switch>
  )
}

/**
 * Expandable tree for an object that lives in the inspected page. It starts
 * collapsed, showing a {@link ValueSummary}; the first time it is opened it
 * loads the object's own properties, with previews, through
 * `Runtime.getProperties`, and keeps them for later toggles. Nested objects
 * become their own trees, so deep structures load one level at a time.
 *
 * Non-enumerable properties are dimmed, and accessor properties are shown as
 * `(...)` without running the getter. If loading fails, the error message is
 * shown inside the tree. Clicks on the tree do not propagate, so it can sit
 * inside clickable rows.
 *
 * @param props.value - Remote object to show. Only values of type `'object'`
 * or `'function'` with an `objectId` can be expanded; others render as a
 * static summary.
 * @param props.name - Property name shown before the value, followed by a
 * colon.
 * @param props.dim - Show the name dimmed, as for non-enumerable properties.
 * Defaults to `false`.
 * @returns An inline tree element.
 *
 * @remarks
 * Needs a {@link SessionContext} provider and throws without one. The loaded
 * properties are a snapshot: they do not update when the page object changes,
 * so render a new tree to refresh. For data that is already local, use
 * `JsonTree` from `@hinano/ui/json-tree`.
 *
 * @example
 * import { ObjectTree, SessionContext } from '@hinano/ui/remote-object'
 *
 * <SessionContext.Provider value={context.session}>
 *   <ObjectTree name="value" value={record.value} />
 * </SessionContext.Provider>
 */
export function ObjectTree(props: { value: RemoteObject; name?: string; dim?: boolean }) {
  const session = useSession()
  const [open, setOpen] = createSignal(false)
  const [children, setChildren] = createSignal<PropertyDescriptor[]>()
  const [error, setError] = createSignal<string>()

  const toggle = async (event: MouseEvent) => {
    event.stopPropagation()
    if (!isExpandable(props.value)) return
    const next = !open()
    setOpen(next)
    if (!next || children()) return
    try {
      const { result } = await session.send('Runtime.getProperties', {
        objectId: props.value.objectId!,
        ownProperties: true,
        generatePreview: true,
      })
      setChildren(result)
    } catch (reason) {
      setError(String((reason as Error).message ?? reason))
    }
  }

  return (
    <span class="tree">
      <span
        class="tree-label"
        classList={{ expandable: isExpandable(props.value), open: open() }}
        onClick={toggle}
      >
        <Show when={props.name !== undefined}>
          <span class="p-name" classList={{ dim: !!props.dim }}>
            {props.name}
          </span>
          :{' '}
        </Show>
        <ValueSummary value={props.value} />
      </span>
      <Show when={open()}>
        <div class="tree-children">
          <Show when={error()}>
            <div class="v-error">{error()}</div>
          </Show>
          <For each={children()}>{(property) => <PropertyRow property={property} />}</For>
        </div>
      </Show>
    </span>
  )
}

function PropertyRow(props: { property: PropertyDescriptor }) {
  const dim = () => !props.property.enumerable
  return (
    <div class="tree-row">
      <Show
        when={props.property.value}
        fallback={
          <>
            <span class="p-name" classList={{ dim: dim() }}>
              {props.property.name}
            </span>
            : <span class="v-null">(...)</span>
          </>
        }
      >
        {(value) => (
          <Show
            when={isExpandable(value())}
            fallback={
              <>
                <span class="p-name" classList={{ dim: dim() }}>
                  {props.property.name}
                </span>
                : <Value value={value()} quoted />
              </>
            }
          >
            <ObjectTree value={value()} name={props.property.name} dim={dim()} />
          </Show>
        )}
      </Show>
    </div>
  )
}
