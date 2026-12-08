import type { CallArgument, ExceptionDetails, RemoteObject, RemoteObjectId } from '@hinano/protocol'
import { hookConsole } from '../console-hook'
import { defineDomain } from '../domain'
import type { AgentEvent } from '../domain'
import { getProperties, serialize } from '../serialize'
import { captureStack, parseStack } from '../stack'

/**
 * Object group of console arguments, reported exceptions, and `Runtime.evaluate` /
 * `Runtime.callFunctionOn` results that did not name a group.
 *
 * @remarks
 * `Runtime.discardConsoleEntries` and `console.clear()` release this whole group.
 */
export const CONSOLE_GROUP = 'console'
const MAX_ENTRIES = 1000

const globalEval = eval

function evaluateExpression(expression: string, replMode: boolean): unknown {
  if (!replMode) return globalEval(expression)
  const source = expression.replace(/^\s*(?:let|const)\s+/, 'var ')
  if (/^\s*\{/.test(source) && !/;\s*$/.test(source)) {
    try {
      return globalEval(`(${source}\n)`)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
  return globalEval(source)
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as PromiseLike<unknown>).then === 'function'
  )
}

function byValue(value: unknown): RemoteObject {
  if (value === undefined) return { type: 'undefined' }
  if (typeof value === 'function') return { type: 'function', value: {} }
  try {
    return {
      type: value === null ? 'object' : (typeof value as RemoteObject['type']),
      value: JSON.parse(JSON.stringify(value) ?? 'null'),
    }
  } catch {
    return { type: 'object', value: undefined, description: String(value) }
  }
}

function parseUnserializable(text: string): unknown {
  if (text === 'NaN') return Number.NaN
  if (text === 'Infinity') return Infinity
  if (text === '-Infinity') return -Infinity
  if (text === '-0') return -0
  if (text.endsWith('n') && typeof BigInt === 'function') return BigInt(text.slice(0, -1))
  return undefined
}

/**
 * The built-in `Runtime` domain: console capture, uncaught errors, evaluation and object
 * inspection. Installed by default (see {@link defaultDomains}).
 *
 * @remarks
 * On install it wraps the target's `console` methods (the original is still called) and
 * listens for `error` and `unhandledrejection`. The last 1000 console calls and exceptions
 * are buffered and replayed on `Runtime.enable`; older entries are dropped and their
 * objects released. The buffer and the hooks exist from agent creation, so logs written
 * before the devtools open are not lost.
 *
 * Evaluation uses an indirect `eval` in the realm where the agent code runs, not in
 * `AgentOptions.target`.
 *
 * Because the console is wrapped, code in the same realm that logs from inside a
 * `Runtime.consoleAPICalled` listener creates an endless loop.
 */
export const runtimeDomain = defineDomain(({ target, store, emit }) => {
  const entries: AgentEvent[] = []
  let exceptionId = 0

  const resolveObject = (objectId: RemoteObjectId): unknown => {
    if (!store.has(objectId)) throw new Error('Could not find object with given id')
    return store.get(objectId)
  }

  const releaseEntry = (event: AgentEvent) => {
    const objects =
      event.method === 'Runtime.consoleAPICalled'
        ? (event as AgentEvent<'Runtime.consoleAPICalled'>).params.args
        : [(event as AgentEvent<'Runtime.exceptionThrown'>).params.exceptionDetails.exception]
    objects.forEach((object) => {
      if (object?.objectId) store.release(object.objectId)
    })
  }

  const record = (event: AgentEvent) => {
    entries.push(event)
    if (entries.length > MAX_ENTRIES) {
      const evicted = entries.shift()
      if (evicted) releaseEntry(evicted)
    }
    emit(event.method, event.params)
  }

  const discard = () => {
    entries.length = 0
    store.releaseGroup(CONSOLE_GROUP)
  }

  const exceptionDetails = (
    text: string,
    error: unknown,
    exception: RemoteObject = serialize(error, store, { group: CONSOLE_GROUP, preview: true }),
    location: Partial<ExceptionDetails> = {},
  ): ExceptionDetails => {
    const stack = error instanceof Error ? parseStack(error.stack) : undefined
    const details: ExceptionDetails = {
      exceptionId: ++exceptionId,
      text,
      lineNumber: 0,
      columnNumber: 0,
      exception,
      ...location,
    }
    if (stack && stack.callFrames.length) details.stackTrace = stack
    return details
  }

  const reportException = (text: string, error: unknown, location?: Partial<ExceptionDetails>) =>
    record({
      method: 'Runtime.exceptionThrown',
      params: {
        timestamp: Date.now(),
        exceptionDetails: exceptionDetails(text, error, undefined, location),
      },
    })

  interface Completion {
    group?: string
    preview?: boolean
    returnByValue?: boolean
    awaitPromise?: boolean
  }

  const complete = async (run: () => unknown, options: Completion) => {
    const group = options.group || CONSOLE_GROUP
    const wrap = (value: unknown) =>
      options.returnByValue
        ? byValue(value)
        : serialize(value, store, { group, preview: !!options.preview })
    try {
      let value = run()
      if (options.awaitPromise && isThenable(value)) value = await value
      return { result: wrap(value) }
    } catch (error) {
      const result = serialize(error, store, { group, preview: !!options.preview })
      return { result, exceptionDetails: exceptionDetails('Uncaught', error, result) }
    }
  }

  const argumentValue = (argument: CallArgument): unknown => {
    if (argument.objectId) return resolveObject(argument.objectId)
    if (argument.unserializableValue) return parseUnserializable(argument.unserializableValue)
    return argument.value
  }

  return {
    names: ['Runtime'],
    install() {
      const cleanups: Array<() => void> = []
      if (target.console) {
        cleanups.push(
          hookConsole(target.console, (type, args, method) => {
            if (type === 'clear') discard()
            record({
              method: 'Runtime.consoleAPICalled',
              params: {
                type,
                args: args.map((arg) =>
                  serialize(arg, store, { group: CONSOLE_GROUP, preview: true }),
                ),
                timestamp: Date.now(),
                stackTrace: method === 'trace' || method === 'error' ? captureStack(3) : undefined,
              },
            })
          }),
        )
      }
      if (typeof target.addEventListener === 'function') {
        const onError = (event: ErrorEvent) => {
          if (!(event instanceof ErrorEvent)) return
          reportException('Uncaught', event.error ?? event.message, {
            url: event.filename,
            lineNumber: (event.lineno || 1) - 1,
            columnNumber: (event.colno || 1) - 1,
          })
        }
        const onRejection = (event: PromiseRejectionEvent) =>
          reportException('Uncaught (in promise)', event.reason)
        target.addEventListener('error', onError)
        target.addEventListener('unhandledrejection', onRejection)
        cleanups.push(() => {
          target.removeEventListener('error', onError)
          target.removeEventListener('unhandledrejection', onRejection)
        })
      }
      return () => cleanups.forEach((cleanup) => cleanup())
    },
    replay: () => entries.slice(),
    dispose: () => {
      entries.length = 0
    },
    handlers: {
      'Runtime.evaluate': (params) =>
        complete(() => evaluateExpression(params.expression, !!params.replMode), {
          group: params.objectGroup,
          preview: params.generatePreview,
          returnByValue: params.returnByValue,
          awaitPromise: params.awaitPromise,
        }),
      'Runtime.callFunctionOn': (params) =>
        complete(
          () => {
            const fn = globalEval(`(${params.functionDeclaration}\n)`) as (
              ...args: unknown[]
            ) => unknown
            const self = params.objectId ? resolveObject(params.objectId) : undefined
            return fn.apply(self, (params.arguments ?? []).map(argumentValue))
          },
          {
            group:
              params.objectGroup ?? (params.objectId ? store.groupOf(params.objectId) : undefined),
            preview: params.generatePreview,
            returnByValue: params.returnByValue,
            awaitPromise: params.awaitPromise,
          },
        ),
      'Runtime.getProperties': (params) => {
        const object = resolveObject(params.objectId)
        if ((typeof object !== 'object' && typeof object !== 'function') || object === null) {
          return { result: [] }
        }
        return {
          result: getProperties(object, store, {
            group: store.groupOf(params.objectId),
            ownProperties: params.ownProperties !== false,
            preview: !!params.generatePreview,
          }),
        }
      },
      'Runtime.releaseObject': ({ objectId }) => {
        store.release(objectId)
        return {}
      },
      'Runtime.releaseObjectGroup': ({ objectGroup }) => {
        store.releaseGroup(objectGroup)
        return {}
      },
      'Runtime.discardConsoleEntries': () => {
        discard()
        return {}
      },
    },
  }
}, 'runtime')
