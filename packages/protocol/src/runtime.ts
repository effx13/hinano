/**
 * Opaque handle to a page-side value held in the agent's object store.
 *
 * @remarks
 * The id stays valid until the object is released with `Runtime.releaseObject`,
 * its whole group is released with `Runtime.releaseObjectGroup`, or the agent is disposed.
 * Using a released id makes the request fail.
 */
export type RemoteObjectId = string

/** The JavaScript `typeof` of a remote value. `null` is reported as `'object'` with subtype `'null'`. */
export type RemoteObjectType =
  | 'object'
  | 'function'
  | 'undefined'
  | 'string'
  | 'number'
  | 'boolean'
  | 'symbol'
  | 'bigint'

/**
 * Finer classification of `'object'` values, used by UIs to pick a renderer.
 *
 * @remarks
 * `'proxy'` is part of the vocabulary but the built-in serializer cannot detect proxies,
 * so they are described as their target's shape.
 */
export type RemoteObjectSubtype =
  | 'array'
  | 'null'
  | 'node'
  | 'regexp'
  | 'date'
  | 'map'
  | 'set'
  | 'weakmap'
  | 'weakset'
  | 'iterator'
  | 'error'
  | 'promise'
  | 'typedarray'
  | 'arraybuffer'
  | 'dataview'
  | 'proxy'

/** One property shown inside an {@link ObjectPreview}. */
export interface PropertyPreview {
  /** Property key. Array previews use the index as the name. */
  name: string
  /** Type of the property value, or `'accessor'` for a getter/setter that was not invoked. */
  type: RemoteObjectType | 'accessor'
  /** Subtype of an object value, such as `'array'` or `'null'`. */
  subtype?: RemoteObjectSubtype
  /**
   * Short text form of the value: strings cut to 100 characters, numbers as text,
   * objects as their description, functions as `''`. Absent for accessors.
   */
  value?: string
}

/**
 * Shallow, size-limited summary of an object so a UI can render `{a: 1, b: 'x', …}`
 * without fetching properties.
 *
 * @remarks
 * Only own enumerable string keys are included: at most 5 for plain objects and 100 for
 * arrays and typed arrays. Getters are never invoked.
 */
export interface ObjectPreview {
  /** Always `'object'` for previews produced by the built-in agent. */
  type: RemoteObjectType
  /** Same as the owning {@link RemoteObject.subtype}. */
  subtype?: RemoteObjectSubtype
  /** Same text as the owning {@link RemoteObject.description}. */
  description?: string
  /** `true` when there were more properties than the preview holds. */
  overflow: boolean
  /** The previewed properties, in key order. */
  properties: PropertyPreview[]
}

/**
 * Mirror of a page-side JavaScript value, modelled on CDP's `Runtime.RemoteObject`.
 *
 * @remarks
 * Primitives that survive JSON (strings, booleans, finite numbers, `null`) are inlined in
 * {@link RemoteObject.value}. Objects, functions and symbols get an
 * {@link RemoteObject.objectId} instead, which can be passed to `Runtime.getProperties`,
 * `Runtime.callFunctionOn` or `DOM.requestNode`.
 *
 * @example
 * ```ts
 * const { result } = await session.send('Runtime.evaluate', { expression: 'document.body' })
 * if (result.objectId) {
 *   const { result: props } = await session.send('Runtime.getProperties', {
 *     objectId: result.objectId,
 *   })
 * }
 * ```
 */
export interface RemoteObject {
  /** The `typeof` of the value. */
  type: RemoteObjectType
  /** Present for `null` and for objects the serializer recognizes. */
  subtype?: RemoteObjectSubtype
  /** Constructor name, such as `'HTMLDivElement'` or `'Map'`. Present for objects and functions. */
  className?: string
  /**
   * The value itself for strings, booleans, finite numbers and `null`, or a JSON copy of the
   * whole value when the request asked for `returnByValue`.
   */
  value?: unknown
  /**
   * Text form of values JSON cannot carry: `'NaN'`, `'Infinity'`, `'-Infinity'`, `'-0'`,
   * and bigints such as `'10n'`. When set, {@link RemoteObject.value} is absent.
   */
  unserializableValue?: string
  /**
   * Human-readable label: numbers as text, `'Array(3)'`, `'div#app.main'`, a function's
   * source, an error's stack. Cut to 1000 characters (4000 for errors). Absent for
   * strings and booleans.
   */
  description?: string
  /** Handle for follow-up requests. Present for objects, functions and symbols. */
  objectId?: RemoteObjectId
  /** Shallow preview, present when the request set `generatePreview`. */
  preview?: ObjectPreview
}

/** One property returned by `Runtime.getProperties`. */
export interface PropertyDescriptor {
  /**
   * Property key as text. Symbol keys use their `Symbol(desc)` form. Internal slots are
   * named `[[Entries]]` (Map/Set contents) and `[[Prototype]]`.
   */
  name: string
  /** Data property value. Absent for accessors. */
  value?: RemoteObject
  /** Getter function of an accessor property. It is not invoked. */
  get?: RemoteObject
  /** Setter function of an accessor property. */
  set?: RemoteObject
  /** Present for data properties only. */
  writable?: boolean
  configurable: boolean
  enumerable: boolean
  /**
   * `true` for the object's own properties, `false` for ones found on the prototype chain.
   * Absent on the synthetic `[[Entries]]` and `[[Prototype]]` entries.
   */
  isOwn?: boolean
}

/** One frame of a {@link StackTrace}. */
export interface CallFrame {
  /** Function name, or `''` for anonymous and top-level code. */
  functionName: string
  /** Script URL as it appears in the stack, or `''` when unknown. */
  url: string
  /** 0-based line number. */
  lineNumber: number
  /** 0-based column number. */
  columnNumber: number
}

/** A parsed JavaScript call stack. */
export interface StackTrace {
  /** Frames from innermost (the throwing or logging call) to outermost. */
  callFrames: CallFrame[]
}

/** Describes an exception thrown during evaluation or reported by the page. */
export interface ExceptionDetails {
  /** Sequence number, unique per agent and increasing. */
  exceptionId: number
  /** Short headline, such as `'Uncaught'` or `'Uncaught (in promise)'`. */
  text: string
  /** 0-based line of the throw site. `0` when the location is unknown. */
  lineNumber: number
  /** 0-based column of the throw site. `0` when the location is unknown. */
  columnNumber: number
  /** Script URL, present when the browser reported it (uncaught `error` events). */
  url?: string
  /** The thrown value. */
  exception?: RemoteObject
  /** Parsed stack, present when the thrown value is an `Error` with a readable stack. */
  stackTrace?: StackTrace
}

/**
 * Which `console` call produced a `Runtime.consoleAPICalled` event.
 *
 * @remarks
 * Names follow CDP rather than the console method: `console.warn` is `'warning'`,
 * `console.group` is `'startGroup'`, `console.groupEnd` is `'endGroup'`. `console.timeLog`
 * is reported as `'log'`.
 */
export type ConsoleAPIType =
  | 'log'
  | 'debug'
  | 'info'
  | 'error'
  | 'warning'
  | 'dir'
  | 'dirxml'
  | 'table'
  | 'trace'
  | 'clear'
  | 'startGroup'
  | 'startGroupCollapsed'
  | 'endGroup'
  | 'assert'
  | 'count'
  | 'timeEnd'

/** Payload of the `Runtime.consoleAPICalled` event. */
export interface ConsoleAPICalledEvent {
  /** The console method that was called. */
  type: ConsoleAPIType
  /**
   * The call's arguments, serialized with previews. `assert` prepends `'Assertion failed:'`;
   * `count` and `timeEnd` send a single preformatted string such as `'default: 3'`.
   */
  args: RemoteObject[]
  /** Epoch milliseconds (`Date.now()`) when the call happened. */
  timestamp: number
  /** Stack of the call site. Present for `console.trace` and `console.error`. */
  stackTrace?: StackTrace
}

/** Payload of the `Runtime.exceptionThrown` event, sent for uncaught errors and unhandled rejections. */
export interface ExceptionThrownEvent {
  /** Epoch milliseconds (`Date.now()`) when the exception was reported. */
  timestamp: number
  exceptionDetails: ExceptionDetails
}

/** Parameters of `Runtime.evaluate`. */
export interface EvaluateParams {
  /** JavaScript source, evaluated as a global script (indirect `eval`). */
  expression: string
  /**
   * Object group the result is registered in, so it can be released in bulk with
   * `Runtime.releaseObjectGroup`.
   * @default 'console'
   */
  objectGroup?: string
  /**
   * Attach an {@link ObjectPreview} to object results.
   * @default false
   */
  generatePreview?: boolean
  /**
   * Console-prompt semantics: a leading `let`/`const` is rewritten to `var` so the binding
   * persists and can be redeclared, and input starting with `{` is tried as an object
   * literal first.
   * @default false
   */
  replMode?: boolean
  /**
   * Accepted for CDP compatibility. Evaluation errors are never reported as
   * `Runtime.exceptionThrown`, only returned in {@link EvaluateResult.exceptionDetails}.
   */
  silent?: boolean
  /**
   * Return a JSON copy in {@link RemoteObject.value} instead of an object handle.
   * Values JSON cannot represent come back with `value: undefined` and a `description`.
   * @default false
   */
  returnByValue?: boolean
  /**
   * If the result is a thenable, wait for it and return the settled value; a rejection is
   * reported as an exception.
   * @default false
   */
  awaitPromise?: boolean
}

/**
 * One argument of `Runtime.callFunctionOn`. Set exactly one of the fields; they are checked
 * in the order `objectId`, `unserializableValue`, `value`.
 */
export interface CallArgument {
  /** A JSON value passed as is. */
  value?: unknown
  /** `'NaN'`, `'Infinity'`, `'-Infinity'`, `'-0'` or a bigint such as `'10n'`. */
  unserializableValue?: string
  /** Pass the page-side object behind this handle. */
  objectId?: RemoteObjectId
}

/** Parameters of `Runtime.callFunctionOn`. */
export interface CallFunctionOnParams {
  /**
   * Function source, such as `'function (key) { return this[key] }'`. It is evaluated as an
   * expression in global scope, so it cannot close over anything.
   */
  functionDeclaration: string
  /** Object used as `this`. Without it, `this` is `undefined`. */
  objectId?: RemoteObjectId
  /** Arguments to call the function with. */
  arguments?: CallArgument[]
  /**
   * Group for the result.
   * @default the group of `objectId`, or `'console'` without one
   */
  objectGroup?: string
  /**
   * Attach an {@link ObjectPreview} to object results.
   * @default false
   */
  generatePreview?: boolean
  /**
   * Return a JSON copy instead of an object handle.
   * @default false
   */
  returnByValue?: boolean
  /**
   * Wait for a returned thenable to settle.
   * @default false
   */
  awaitPromise?: boolean
  /** Accepted for CDP compatibility; has no effect. */
  silent?: boolean
}

/** Result of `Runtime.evaluate` and `Runtime.callFunctionOn`. */
export interface EvaluateResult {
  /** The completion value, or the thrown value when {@link EvaluateResult.exceptionDetails} is set. */
  result: RemoteObject
  /** Present when the code threw (or the awaited promise rejected). The request itself still succeeds. */
  exceptionDetails?: ExceptionDetails
}

/** Parameters of `Runtime.getProperties`. */
export interface GetPropertiesParams {
  /** Object to list. Primitive handles return an empty list. */
  objectId: RemoteObjectId
  /**
   * List only own properties, plus the synthetic `[[Entries]]` (for Map and Set) and
   * `[[Prototype]]` entries. When `false`, the whole prototype chain is walked instead and
   * inherited properties have `isOwn: false`.
   *
   * @remarks Unlike CDP, this defaults to `true`.
   * @default true
   */
  ownProperties?: boolean
  /**
   * Attach previews to object-valued properties.
   * @default false
   */
  generatePreview?: boolean
}

/** Result of `Runtime.getProperties`. */
export interface GetPropertiesResult {
  /**
   * The properties, string keys before symbols. Objects with more than 1000 index keys are
   * cut to the first 1000 indices. Values are registered in the same group as the object.
   */
  result: PropertyDescriptor[]
}
