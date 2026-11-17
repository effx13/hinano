import type {
  ObjectPreview,
  PropertyDescriptor,
  PropertyPreview,
  RemoteObject,
  Session,
} from '@noah/protocol'
import { createContext, createSignal, For, Match, Show, Switch, useContext } from 'solid-js'
import { functionSignature } from './format'

/**
 * Protocol session used by remote object views to expand properties. Provide it once around a panel.
 */
export const SessionContext = createContext<Session>()

/**
 * Handler for opening a DOM node value elsewhere, such as in the Elements panel. When it is
 * provided, node values get a small reveal button.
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
  if (!session) throw new Error('noah: missing SessionContext')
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

/** One-line preview of a remote object, such as `{a: 1, b: "x"}` or `ƒ handler(event)`. */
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
 * Renders any remote value the way the console does. Objects and functions become expandable trees.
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
 * Expandable tree for a page object. Children load on demand through `Runtime.getProperties`.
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
