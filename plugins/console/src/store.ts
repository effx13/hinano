import type {
  ConsoleAPICalledEvent,
  ConsoleAPIType,
  ExceptionThrownEvent,
  RemoteObject,
  Session,
  StackTrace,
} from '@hinano/protocol'
import { createSignal } from 'solid-js'
import { plainText } from './format'

export type Level = 'verbose' | 'info' | 'warning' | 'error'

export type EntryKind = 'log' | 'command' | 'result' | 'exception' | 'system'

export interface ConsoleEntry {
  id: number
  kind: EntryKind
  type: ConsoleAPIType | EntryKind
  level: Level
  args: RemoteObject[]
  depth: number
  timestamp: number
  text?: string
  stackTrace?: StackTrace
}

const LEVELS: Partial<Record<ConsoleAPIType, Level>> = {
  debug: 'verbose',
  warning: 'warning',
  error: 'error',
  assert: 'error',
}

export const MAX_ENTRIES = 1000

export function entryText(entry: ConsoleEntry): string {
  return entry.text ?? entry.args.map(plainText).join(' ')
}

export function createConsoleStore(session: Session, onErrorCount?: (count: number) => void) {
  const [entries, setEntries] = createSignal<ConsoleEntry[]>([])
  let errors = 0
  let nextId = 1
  let depth = 0
  let pending: ConsoleEntry[] = []
  let scheduled = false

  const flush = () => {
    scheduled = false
    const batch = pending
    pending = []
    setEntries((list) => {
      const next = list.concat(batch)
      return next.length > MAX_ENTRIES ? next.slice(next.length - MAX_ENTRIES) : next
    })
  }

  const push = (
    entry: Omit<ConsoleEntry, 'id' | 'depth' | 'timestamp'> & { timestamp?: number },
  ) => {
    pending.push({ timestamp: Date.now(), ...entry, id: nextId++, depth })
    if (entry.level === 'error') onErrorCount?.(++errors)

    if (!scheduled) {
      scheduled = true
      queueMicrotask(flush)
    }
  }

  const reset = () => {
    pending = []
    depth = 0
    errors = 0
    onErrorCount?.(0)
    setEntries([])
  }

  const onConsole = (event: ConsoleAPICalledEvent) => {
    if (event.type === 'clear') {
      reset()
      push({ kind: 'system', type: 'system', level: 'info', args: [], text: 'Console was cleared' })
      return
    }
    if (event.type === 'endGroup') {
      depth = Math.max(0, depth - 1)
      return
    }
    push({
      kind: 'log',
      type: event.type,
      level: LEVELS[event.type] ?? 'info',
      args: event.args,
      timestamp: event.timestamp,
      stackTrace: event.stackTrace,
    })
    if (event.type === 'startGroup' || event.type === 'startGroupCollapsed') depth++
  }

  const onException = (event: ExceptionThrownEvent) => {
    const { exceptionDetails } = event
    push({
      kind: 'exception',
      type: 'exception',
      level: 'error',
      args: exceptionDetails.exception ? [exceptionDetails.exception] : [],
      text: exceptionDetails.text,
      timestamp: event.timestamp,
      stackTrace: exceptionDetails.stackTrace,
    })
  }

  const disposers = [
    session.on('Runtime.consoleAPICalled', onConsole),
    session.on('Runtime.exceptionThrown', onException),
  ]

  void session.send('Runtime.enable', {})

  const evaluate = async (expression: string) => {
    push({ kind: 'command', type: 'command', level: 'info', args: [], text: expression })
    const response = await session.send('Runtime.evaluate', {
      expression,
      objectGroup: 'console',
      replMode: true,
      generatePreview: true,
    })
    if (response.exceptionDetails) {
      push({
        kind: 'exception',
        type: 'exception',
        level: 'error',
        args: [response.result],
        text: response.exceptionDetails.text,
      })
    } else {
      push({ kind: 'result', type: 'result', level: 'info', args: [response.result] })
    }
  }

  const clear = () => {
    reset()
    void session.send('Runtime.discardConsoleEntries', {})
  }

  const dispose = () => disposers.forEach((off) => off())

  return { entries, evaluate, clear, dispose }
}

export type ConsoleStore = ReturnType<typeof createConsoleStore>
