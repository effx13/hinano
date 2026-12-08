import { describe, expect, it } from 'vitest'
import { collectGlobal, createTargets } from '../src/targets'

describe('targets', () => {
  it('adds unique values and selects the first', () => {
    const targets = createTargets<object>()
    const a = {}
    const b = {}
    targets.add(a, 'a')
    targets.add(a, 'again')
    targets.add(b, 'b')

    expect(targets.list.get().map((t) => t.label)).toEqual(['a', 'b'])
    expect(targets.selected.get()?.value).toBe(a)

    targets.select(targets.list.get()[1]!.id)
    expect(targets.selected.get()?.value).toBe(b)
  })

  it('evicts the oldest unselected target past the limit', () => {
    const targets = createTargets<object>()
    const values = Array.from({ length: 9 }, () => ({}))
    values.forEach((value, index) => targets.add(value, String(index)))

    const labels = targets.list.get().map((t) => t.label)
    expect(labels).toHaveLength(8)
    expect(labels).toContain('0')
    expect(labels).not.toContain('1')
  })

  it('collects values assigned to a global in order', () => {
    const targets = createTargets<object>()
    const name = `__hinanoTargetTest${Date.now()}`
    const off = collectGlobal(targets, name)
    const host = globalThis as unknown as Record<string, unknown>

    host[name] = { first: true }
    host[name] = { second: true }
    off()

    expect(targets.list.get().map((t) => t.label)).toEqual([`window.${name}`, `window.${name} #2`])
    delete host[name]
  })
})
