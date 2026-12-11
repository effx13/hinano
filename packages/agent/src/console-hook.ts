import type { ConsoleAPIType } from '@hinano/protocol'
import { disguise } from './disguise'

export type ConsoleMethod = keyof typeof METHODS

const METHODS = {
  log: 'log',
  info: 'info',
  warn: 'warning',
  error: 'error',
  debug: 'debug',
  dir: 'dir',
  dirxml: 'dirxml',
  table: 'table',
  trace: 'trace',
  clear: 'clear',
  group: 'startGroup',
  groupCollapsed: 'startGroupCollapsed',
  groupEnd: 'endGroup',
  assert: 'assert',
  count: 'count',
  timeEnd: 'timeEnd',
} as const satisfies Record<string, ConsoleAPIType>

export type ConsoleCall = (type: ConsoleAPIType, args: unknown[], method: ConsoleMethod) => void

type AnyFn = (...args: unknown[]) => unknown

function label(value: unknown): string {
  return value === undefined ? 'default' : String(value)
}

export function hookConsole(target: Console, onCall: ConsoleCall): () => void {
  const originals = new Map<string, AnyFn>()
  const counts = new Map<string, number>()
  const timers = new Map<string, number>()
  const console = target as unknown as Record<string, AnyFn>

  const wrap = (name: string, fn: (...args: unknown[]) => void) => {
    const original = console[name]
    if (typeof original === 'function') originals.set(name, original)
    console[name] = function (this: unknown, ...args: unknown[]) {
      try {
        fn(...args)
      } finally {
        if (original) original.apply(this, args)
      }
    }
    disguise(console[name]!, original)
  }

  for (const name of Object.keys(METHODS) as ConsoleMethod[]) {
    const type = METHODS[name]
    if (name === 'assert') {
      wrap(name, (condition, ...rest) => {
        if (!condition) onCall(type, ['Assertion failed:', ...rest], name)
      })
    } else if (name === 'count') {
      wrap(name, (value) => {
        const key = label(value)
        const next = (counts.get(key) || 0) + 1
        counts.set(key, next)
        onCall(type, [`${key}: ${next}`], name)
      })
    } else if (name === 'timeEnd') {
      wrap(name, (value) => {
        const key = label(value)
        const start = timers.get(key)
        if (start === undefined) return
        timers.delete(key)
        onCall(type, [`${key}: ${now() - start}ms`], name)
      })
    } else {
      wrap(name, (...args) => {
        onCall(type, args, name)
      })
    }
  }

  wrap('countReset', (value) => counts.delete(label(value)))
  wrap('time', (value) => timers.set(label(value), now()))
  wrap('timeLog', (value, ...rest) => {
    const key = label(value)
    const start = timers.get(key)
    if (start !== undefined) onCall('log', [`${key}: ${now() - start}ms`, ...rest], 'log')
  })

  return () => {
    originals.forEach((fn, name) => (console[name] = fn))
    originals.clear()
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}
