import { describe, expect, it, vi } from 'vitest'
import type { ConsoleCall } from '../src/console-hook'
import { hookConsole } from '../src/console-hook'

function fakeConsole() {
  const calls: unknown[][] = []
  const target = {
    log(...args: unknown[]) {
      calls.push(['log', ...args])
    },
    warn(...args: unknown[]) {
      calls.push(['warn', ...args])
    },
  }
  return { target, calls }
}

describe('hookConsole', () => {
  it('keeps the wrapped methods looking like the originals', () => {
    const { target } = fakeConsole()
    const { log, warn } = target
    const restore = hookConsole(target as unknown as Console, vi.fn<ConsoleCall>())

    expect(target.log).not.toBe(log)
    expect(target.log.name).toBe('log')
    expect(String(target.log)).toBe(String(log))
    expect(target.warn.name).toBe('warn')

    restore()
    expect(target.log).toBe(log)
    expect(target.warn).toBe(warn)
  })

  it('reports calls and still calls the originals', () => {
    const { target, calls } = fakeConsole()
    const onCall = vi.fn<ConsoleCall>()
    const restore = hookConsole(target as unknown as Console, onCall)

    target.log('a', 1)
    target.warn('b')

    expect(onCall).toHaveBeenCalledWith('log', ['a', 1], 'log')
    expect(onCall).toHaveBeenCalledWith('warning', ['b'], 'warn')
    expect(calls).toEqual([
      ['log', 'a', 1],
      ['warn', 'b'],
    ])
    restore()
  })

  it('keeps the real console.log named log', () => {
    const restore = hookConsole(console, vi.fn<ConsoleCall>())
    expect(console.log.name).toBe('log')
    expect(console.error.name).toBe('error')
    restore()
  })
})
