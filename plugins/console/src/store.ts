import type {
  ConsoleAPICalledEvent,
  ConsoleAPIType,
  ExceptionDetails,
  RemoteObject,
  Session,
  StackTrace,
} from '@hinano/protocol'
import { createSignal } from 'solid-js'
import type { Signal } from 'solid-js'
import { plainText } from './format'
import { wrapAwait } from './repl'

export type Level = 'verbose' | 'info' | 'warning' | 'error'

export type EntryKind = 'log' | 'command' | 'result' | 'exception' | 'system'

export interface ConsoleEntry {
  id: number
  kind: EntryKind
  type: ConsoleAPIType | EntryKind
  level: Level
  args: RemoteObject[]
  /** The `console.group` the entry is in. */
  parent?: ConsoleEntry
  /** Whether a group shows its entries. */
  open: Signal<boolean>
  /** How many times in a row the message was logged. */
  count: Signal<number>
  text?: string
  stackTrace?: StackTrace
  /** Where the message was logged, as in `app.js:12`. */
  source?: string
}

const LEVELS: Partial<Record<ConsoleAPIType, Level>> = {
  debug: 'verbose',
  warning: 'warning',
  error: 'error',
  assert: 'error',
}

export const MAX_ENTRIES = 1000

export const isGroup = (entry: ConsoleEntry): boolean => entry.type.startsWith('startGroup')

export function entryText({ text, args, source }: ConsoleEntry): string {
  return [
    text,
    source,
    args.map((arg) => [
      plainText(arg),
      arg.preview?.properties.map(({ name, value }) => `${name}: ${value}`),
    ]),
  ].join(' ')
}

/**
 * Builds the test behind the filter box: words that must all appear, where a leading `-`
 * excludes the word instead.
 *
 * @param query - What the user typed. Case is ignored.
 * @returns A function that tells whether a message's text passes.
 *
 * @example
 * createFilter('fetch -done')('Fetch failed') // true
 */
export function createFilter(query: string): (text: string) => boolean {
  const words = query.toLowerCase().split(/\s+/)
  return (text) => {
    const lower = text.toLowerCase()
    return words.every((word) =>
      /^-./.test(word) ? !lower.includes(word.slice(1)) : lower.includes(word),
    )
  }
}

/**
 * Short name of the place a message was logged from.
 *
 * @param stack - Stack of the message. Its first frame is the place.
 * @returns The name, as in `app.js:12`, or `undefined` when the stack is missing or empty.
 */
export function sourceName(stack: StackTrace | undefined): string | undefined {
  const frame = stack?.callFrames[0]
  const file = frame?.url.split(/[?#]/)[0]!.split(/\/|, /).pop()
  return frame && `${file || '(index)'}:${frame.lineNumber + 1}`
}

// Like Chrome, messages that log an object are never merged, because each object is its own.
function repeatKey(entry: ConsoleEntry) {
  return entry.source &&
    !isGroup(entry) &&
    !entry.args.some((arg) => arg.objectId && arg.subtype !== 'error')
    ? JSON.stringify([entry.type, entryText(entry), entry.parent?.id, entry.stackTrace])
    : undefined
}

export function createConsoleStore(session: Session, onErrorCount?: (count: number) => void) {
  const [entries, setEntries] = createSignal<ConsoleEntry[]>([])
  let errors = 0
  let nextId = 1
  let group: ConsoleEntry | undefined
  let lastKey: string | undefined
  let pending: ConsoleEntry[] = []
  let scheduled = false

  const flush = () => {
    scheduled = false
    const batch = pending
    pending = []
    setEntries((list) => {
      const next = list.slice()
      for (const entry of batch) {
        const key = repeatKey(entry)
        if (key && key === lastKey) next[next.length - 1]!.count[1]((count) => count + 1)
        else next.push(entry)
        lastKey = key
      }
      // Nothing could open a dropped group again.
      next.splice(0, Math.max(0, next.length - MAX_ENTRIES)).forEach((entry) => entry.open[1](true))
      return next
    })
  }

  const push = (event: Pick<ConsoleEntry, 'kind'> & Partial<ConsoleEntry>) => {
    const entry: ConsoleEntry = {
      type: event.kind,
      level: 'info',
      args: [],
      ...event,
      id: nextId++,
      parent: event.kind === 'log' ? group : undefined,
      source: sourceName(event.stackTrace),
      open: createSignal(event.type !== 'startGroupCollapsed'),
      count: createSignal(1),
    }
    pending.push(entry)
    if (entry.level === 'error') onErrorCount?.(++errors)

    if (!scheduled) {
      scheduled = true
      queueMicrotask(flush)
    }
    return entry
  }

  const reset = () => {
    pending = []
    group = lastKey = undefined
    errors = 0
    onErrorCount?.(0)
    setEntries([])
  }

  const onConsole = (event: ConsoleAPICalledEvent) => {
    if (event.type === 'clear') {
      reset()
      push({ kind: 'system', text: 'Console was cleared' })
      return
    }
    if (event.type === 'endGroup') {
      group = group?.parent
      return
    }
    const entry = push({
      kind: 'log',
      type: event.type,
      level: LEVELS[event.type] ?? 'info',
      args: event.args,
      stackTrace: event.stackTrace,
    })
    if (isGroup(entry)) group = entry
  }

  const pushException = ({ exception, text, stackTrace }: ExceptionDetails) =>
    push({
      kind: 'exception',
      level: 'error',
      args: exception ? [exception] : [],
      text,
      stackTrace,
    })

  const disposers = [
    session.on('Runtime.consoleAPICalled', onConsole),
    session.on('Runtime.exceptionThrown', (event) => pushException(event.exceptionDetails)),
  ]

  void session.send('Runtime.enable', {})

  const evaluate = async (code: string) => {
    push({ kind: 'command', text: code })
    const expression = wrapAwait(code)
    const { result, exceptionDetails } = await session.send('Runtime.evaluate', {
      expression,
      awaitPromise: expression !== code,
      objectGroup: 'console',
      replMode: true,
      generatePreview: true,
    })
    if (exceptionDetails) pushException(exceptionDetails)
    else push({ kind: 'result', args: [result] })
  }

  const clear = () => {
    reset()
    void session.send('Runtime.discardConsoleEntries', {})
  }

  const dispose = () => disposers.forEach((off) => off())

  return { entries, evaluate, clear, dispose }
}

export type ConsoleStore = ReturnType<typeof createConsoleStore>
