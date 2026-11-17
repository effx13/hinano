export type RemoteObjectId = string

export type RemoteObjectType =
  | 'object'
  | 'function'
  | 'undefined'
  | 'string'
  | 'number'
  | 'boolean'
  | 'symbol'
  | 'bigint'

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

export interface PropertyPreview {
  name: string
  type: RemoteObjectType | 'accessor'
  subtype?: RemoteObjectSubtype
  value?: string
}

export interface ObjectPreview {
  type: RemoteObjectType
  subtype?: RemoteObjectSubtype
  description?: string
  overflow: boolean
  properties: PropertyPreview[]
}

export interface RemoteObject {
  type: RemoteObjectType
  subtype?: RemoteObjectSubtype
  className?: string
  value?: unknown
  unserializableValue?: string
  description?: string
  objectId?: RemoteObjectId
  preview?: ObjectPreview
}

export interface PropertyDescriptor {
  name: string
  value?: RemoteObject
  get?: RemoteObject
  set?: RemoteObject
  writable?: boolean
  configurable: boolean
  enumerable: boolean
  isOwn?: boolean
}

export interface CallFrame {
  functionName: string
  url: string
  lineNumber: number
  columnNumber: number
}

export interface StackTrace {
  callFrames: CallFrame[]
}

export interface ExceptionDetails {
  exceptionId: number
  text: string
  lineNumber: number
  columnNumber: number
  url?: string
  exception?: RemoteObject
  stackTrace?: StackTrace
}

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

export interface ConsoleAPICalledEvent {
  type: ConsoleAPIType
  args: RemoteObject[]
  timestamp: number
  stackTrace?: StackTrace
}

export interface ExceptionThrownEvent {
  timestamp: number
  exceptionDetails: ExceptionDetails
}

export interface EvaluateParams {
  expression: string
  objectGroup?: string
  generatePreview?: boolean
  replMode?: boolean
  silent?: boolean
  returnByValue?: boolean
  awaitPromise?: boolean
}

export interface CallArgument {
  value?: unknown
  unserializableValue?: string
  objectId?: RemoteObjectId
}

export interface CallFunctionOnParams {
  functionDeclaration: string
  objectId?: RemoteObjectId
  arguments?: CallArgument[]
  objectGroup?: string
  generatePreview?: boolean
  returnByValue?: boolean
  awaitPromise?: boolean
  silent?: boolean
}

export interface EvaluateResult {
  result: RemoteObject
  exceptionDetails?: ExceptionDetails
}

export interface GetPropertiesParams {
  objectId: RemoteObjectId
  ownProperties?: boolean
  generatePreview?: boolean
}

export interface GetPropertiesResult {
  result: PropertyDescriptor[]
}
