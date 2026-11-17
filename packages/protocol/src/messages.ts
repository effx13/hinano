import type {
  CallFunctionOnParams,
  ConsoleAPICalledEvent,
  EvaluateParams,
  EvaluateResult,
  ExceptionThrownEvent,
  GetPropertiesParams,
  GetPropertiesResult,
  RemoteObjectId,
} from './runtime'

export type Empty = Record<string, never>

export interface ProtocolMethods {
  'Runtime.enable': { params: Empty; result: Empty }
  'Runtime.disable': { params: Empty; result: Empty }
  'Runtime.evaluate': { params: EvaluateParams; result: EvaluateResult }
  'Runtime.callFunctionOn': { params: CallFunctionOnParams; result: EvaluateResult }
  'Runtime.getProperties': { params: GetPropertiesParams; result: GetPropertiesResult }
  'Runtime.releaseObject': { params: { objectId: RemoteObjectId }; result: Empty }
  'Runtime.releaseObjectGroup': { params: { objectGroup: string }; result: Empty }
  'Runtime.discardConsoleEntries': { params: Empty; result: Empty }
}

export interface ProtocolEvents {
  'Runtime.consoleAPICalled': ConsoleAPICalledEvent
  'Runtime.exceptionThrown': ExceptionThrownEvent
  'Runtime.executionContextsCleared': Empty
}

export type MethodName = keyof ProtocolMethods
export type EventName = keyof ProtocolEvents
export type ParamsOf<M extends MethodName> = ProtocolMethods[M]['params']
export type ResultOf<M extends MethodName> = ProtocolMethods[M]['result']

export interface RequestMessage<M extends MethodName = MethodName> {
  id: number
  method: M
  params: ParamsOf<M>
}

export interface ResponseMessage<M extends MethodName = MethodName> {
  id: number
  result?: ResultOf<M>
  error?: { code: number; message: string }
}

export interface EventMessage<E extends EventName = EventName> {
  method: E
  params: ProtocolEvents[E]
}

export type Message = RequestMessage | ResponseMessage | EventMessage

export const ErrorCode = {
  MethodNotFound: -32601,
  InvalidParams: -32602,
  ServerError: -32000,
} as const

export function isRequest(message: Message): message is RequestMessage {
  return 'id' in message && 'method' in message
}

export function isResponse(message: Message): message is ResponseMessage {
  return 'id' in message && !('method' in message)
}

export function isEvent(message: Message): message is EventMessage {
  return !('id' in message)
}

export function domainOf(method: string): string {
  return method.slice(0, method.indexOf('.'))
}
