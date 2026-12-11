import type {
  ObjectPreview,
  PropertyDescriptor,
  PropertyPreview,
  RemoteObject,
  RemoteObjectSubtype,
} from '@hinano/protocol'
import type { ObjectStore } from './object-store'

const MAX_DESCRIPTION = 1000
const MAX_PREVIEW_PROPS = 5
const MAX_PREVIEW_INDICES = 100
const MAX_PROPERTIES = 1000

const toString = Object.prototype.toString
const TAGS = /^(RegExp|Date|(Weak)?(Map|Set)|Promise|ArrayBuffer|Error)$/

function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

function truncate(text: string, max = MAX_DESCRIPTION): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function isNode(value: object): value is Node {
  return typeof Node === 'function' && value instanceof Node
}

/**
 * Classifies a value into a protocol {@link RemoteObjectSubtype}.
 *
 * @param value - Any value.
 * @returns `'null'` for `null`, a subtype for recognized objects (arrays, DOM nodes, errors,
 * typed arrays, regexps, dates, maps, sets, promises, iterators and so on), or `undefined`
 * for plain objects and non-objects.
 *
 * @example
 * ```ts
 * subtypeOf([1, 2]) // 'array'
 * subtypeOf(new Map()) // 'map'
 * subtypeOf({}) // undefined
 * ```
 */
export function subtypeOf(value: unknown): RemoteObjectSubtype | undefined {
  if (value === null) return 'null'
  if (typeof value !== 'object') return undefined
  if (Array.isArray(value)) return 'array'
  if (isNode(value)) return 'node'
  if (value instanceof Error) return 'error'
  if (ArrayBuffer.isView(value)) return value instanceof DataView ? 'dataview' : 'typedarray'
  const tag = attempt(() => toString.call(value).slice(8, -1), 'Object')
  if (TAGS.test(tag)) return tag.toLowerCase() as RemoteObjectSubtype
  return tag.endsWith('Iterator') ? 'iterator' : undefined
}

/**
 * Best-effort class name of an object, as shown in `RemoteObject.className`.
 *
 * @param value - Any object.
 * @returns The prototype's `constructor.name`, else the `Symbol.toStringTag` / internal tag
 * (`'Object'` for null-prototype objects), else `'Object'` if inspecting it throws.
 */
export function classNameOf(value: object): string {
  return attempt(() => {
    const proto = Object.getPrototypeOf(value)
    const ctor = proto && proto.constructor
    const name = typeof ctor === 'function' && ctor.name
    return name || toString.call(value).slice(8, -1)
  }, 'Object')
}

function describeNode(node: Node): string {
  if (node.nodeType === 1) {
    const el = node as Element
    let text = el.tagName.toLowerCase()
    if (el.id) text += `#${el.id}`
    const cls = el.getAttribute('class')
    if (cls && cls.trim()) text += `.${cls.trim().split(/\s+/).join('.')}`
    return text
  }
  return node.nodeName
}

function describeFunction(fn: Function): string {
  return truncate(
    attempt(() => Function.prototype.toString.call(fn), 'function () { [native code] }'),
  )
}

function describe(value: object, subtype: RemoteObjectSubtype | undefined, className: string) {
  switch (subtype) {
    case 'array':
    case 'typedarray':
    case 'arraybuffer':
    case 'map':
    case 'set': {
      const { length, size, byteLength } = value as Record<string, unknown>
      return `${className}(${length ?? size ?? byteLength})`
    }
    case 'node':
      return describeNode(value as Node)
    case 'regexp':
    case 'date':
      return String(value)
    case 'error': {
      const { message, stack, cause } = value as Error & { cause?: unknown }
      // Only V8 puts the message in the stack.
      const complete = stack?.includes(message) && (/^\s*at /m.test(stack) || stack === `${value}`)
      const text = complete ? stack! : `${value}\n${stack ?? ''}`.trim()
      return truncate(
        cause instanceof Error ? `${text}\nCaused by: ${describeObject(cause, 'error')}` : text,
        4000,
      )
    }
  }
  return className
}

export function describeObject(value: object, subtype: RemoteObjectSubtype | undefined): string {
  const className = classNameOf(value)
  // Built-in getters throw on prototypes such as Map.prototype.
  return attempt(() => describe(value, subtype, className), className)
}

function unserializable(value: number | bigint): string | undefined {
  if (typeof value === 'bigint') return `${value}n`
  if (Object.is(value, -0)) return '-0'
  return Number.isFinite(value) ? undefined : String(value)
}

function previewValue(value: unknown): PropertyPreview['value'] {
  switch (typeof value) {
    case 'string':
      return truncate(value, 100)
    case 'number':
    case 'bigint':
      return unserializable(value) ?? String(value)
    case 'boolean':
    case 'undefined':
      return String(value)
    case 'symbol':
      return String(value)
    case 'function':
      return ''
  }
  if (value === null) return 'null'
  const subtype = subtypeOf(value)
  if (subtype === 'error') return classNameOf(value as object)
  return truncate(describeObject(value as object, subtype), 100)
}

function previewEntry(name: string, value: unknown): PropertyPreview {
  const type = typeof value === 'object' || value === null ? 'object' : typeof value
  const entry: PropertyPreview = { name, type, value: previewValue(value) }
  const subtype = subtypeOf(value)
  if (subtype) entry.subtype = subtype
  return entry
}

export function createPreview(
  value: object,
  subtype: RemoteObjectSubtype | undefined,
): ObjectPreview {
  const properties: PropertyPreview[] = []
  const isList = subtype === 'array' || subtype === 'typedarray'
  const limit = isList ? MAX_PREVIEW_INDICES : MAX_PREVIEW_PROPS
  let overflow = false
  const isFull = () => (overflow = properties.length >= limit)
  if (subtype === 'map' || subtype === 'set') {
    attempt(() => {
      for (const item of value as Iterable<unknown[]>) {
        if (isFull()) break
        properties.push(
          subtype === 'map'
            ? previewEntry(previewValue(item[0])!, item[1])
            : previewEntry('', item),
        )
      }
    }, undefined)
  }
  const keys = attempt(() => Object.keys(value), [] as string[])
  for (const key of keys) {
    if (isFull()) break
    const descriptor = attempt(() => Object.getOwnPropertyDescriptor(value, key), undefined)
    if (!descriptor) continue
    if ('value' in descriptor) properties.push(previewEntry(key, descriptor.value))
    else properties.push({ name: key, type: 'accessor' })
  }
  const preview: ObjectPreview = {
    type: 'object',
    description: describeObject(value, subtype),
    overflow,
    properties,
  }
  if (subtype) preview.subtype = subtype
  return preview
}

/** Options for {@link serialize}. */
export interface SerializeOptions {
  /** Object group for any ids the value gets, such as {@link CONSOLE_GROUP} or your panel's own. */
  group: string
  /**
   * Attach an `ObjectPreview` to object results.
   * @default false
   */
  preview?: boolean
}

/**
 * Converts a page-side value into a protocol {@link RemoteObject}, registering it in the store
 * when it cannot be sent inline.
 *
 * @param value - Any value.
 * @param store - Store that receives objects, functions and symbols (usually `context.store`).
 * @param options - Object group and whether to build a preview.
 * @returns A remote object. Strings, booleans, finite numbers and `null` are inlined;
 * `NaN`, infinities, `-0` and bigints use `unserializableValue`; objects, functions and
 * symbols get an `objectId` plus `className` and `description`.
 *
 * @remarks
 * Getters are never invoked. Every call registers a new id, even
 * for a value that is already in the store.
 *
 * @example
 * ```ts
 * const remote = serialize(document.body, context.store, { group: 'my-panel', preview: true })
 * ```
 */
export function serialize(
  value: unknown,
  store: ObjectStore,
  options: SerializeOptions,
): RemoteObject {
  switch (typeof value) {
    case 'undefined':
      return { type: 'undefined' }
    case 'string':
    case 'boolean':
      return { type: typeof value as 'string' | 'boolean', value }
    case 'number': {
      const special = unserializable(value)
      return special
        ? { type: 'number', unserializableValue: special, description: special }
        : { type: 'number', value, description: String(value) }
    }
    case 'bigint': {
      const text = `${value}n`
      return { type: 'bigint', unserializableValue: text, description: text }
    }
    case 'symbol':
      return {
        type: 'symbol',
        description: String(value),
        objectId: store.register(value, options.group),
      }
    case 'function':
      return {
        type: 'function',
        className: 'Function',
        description: describeFunction(value),
        objectId: store.register(value, options.group),
      }
  }
  if (value === null) return { type: 'object', subtype: 'null', value: null }
  const object = value as object
  const subtype = subtypeOf(object)
  const remote: RemoteObject = {
    type: 'object',
    className: classNameOf(object),
    description: describeObject(object, subtype),
    objectId: store.register(object, options.group),
  }
  if (subtype) remote.subtype = subtype
  if (options.preview) remote.preview = createPreview(object, subtype)
  return remote
}

function isIndexKey(key: string): boolean {
  return /^(0|[1-9]\d*)$/.test(key)
}

function ownKeys(target: object): PropertyKey[] {
  const names = attempt(() => Object.getOwnPropertyNames(target), [] as string[])
  const symbols = attempt(() => Object.getOwnPropertySymbols(target), [] as symbol[])
  let indices = 0
  const keys: PropertyKey[] = []
  for (const name of names) {
    if (isIndexKey(name) && ++indices > MAX_PROPERTIES) continue
    keys.push(name)
  }
  return keys.concat(symbols)
}

function entriesOf(
  target: object,
  subtype: RemoteObjectSubtype | undefined,
): unknown[] | undefined {
  if (subtype === 'map')
    return attempt(
      () =>
        Array.from((target as Map<unknown, unknown>).entries(), ([key, value]) => ({ key, value })),
      [],
    )
  if (subtype === 'set') return attempt(() => Array.from((target as Set<unknown>).values()), [])
  return undefined
}

/**
 * Lists an object's properties as protocol property descriptors, the way
 * `Runtime.getProperties` does.
 *
 * @param target - Object to inspect.
 * @param store - Store that receives object-valued properties.
 * @param options - `group` for new ids; `ownProperties` to list only own properties plus the
 * synthetic `[[Entries]]` (Map and Set contents) and `[[Prototype]]` entries, or `false` to
 * walk the prototype chain instead; `preview` to attach previews to object values.
 * @returns Descriptors with string keys before symbols on each level. Accessors are reported
 * with their `get`/`set` functions and are never invoked. Only the first 1000 index keys of
 * an object are listed.
 */
export function getProperties(
  target: object,
  store: ObjectStore,
  options: { group: string; ownProperties: boolean; preview: boolean },
): PropertyDescriptor[] {
  const result: PropertyDescriptor[] = []
  const seen = new Set<PropertyKey>()
  const wrap = (value: unknown) =>
    serialize(value, store, { group: options.group, preview: options.preview })
  let current: object | null = target
  let isOwn = true
  while (current) {
    for (const key of ownKeys(current)) {
      if (seen.has(key)) continue
      seen.add(key)
      const descriptor = attempt(() => Object.getOwnPropertyDescriptor(current, key), undefined)
      if (!descriptor) continue
      const entry: PropertyDescriptor = {
        name: String(key),
        configurable: !!descriptor.configurable,
        enumerable: !!descriptor.enumerable,
        isOwn,
      }
      if ('value' in descriptor) {
        entry.value = wrap(descriptor.value)
        entry.writable = !!descriptor.writable
      } else {
        if (descriptor.get) entry.get = wrap(descriptor.get)
        if (descriptor.set) entry.set = wrap(descriptor.set)
      }
      result.push(entry)
    }
    if (options.ownProperties) break
    current = attempt(() => Object.getPrototypeOf(current), null)
    isOwn = false
  }
  if (options.ownProperties) {
    const entries = entriesOf(target, subtypeOf(target))
    if (entries) {
      result.push({
        name: '[[Entries]]',
        value: wrap(entries),
        configurable: false,
        enumerable: false,
      })
    }
    const proto = attempt(() => Object.getPrototypeOf(target), null)
    if (proto) {
      result.push({
        name: '[[Prototype]]',
        value: serialize(proto, store, { group: options.group }),
        configurable: false,
        enumerable: false,
      })
    }
  }
  return result
}
