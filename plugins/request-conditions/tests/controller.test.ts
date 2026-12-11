import { createStorage } from '@hinano/plugin-kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createConditions } from '../src/controller'
import type { Conditions } from '../src/controller'
import { cleanRule } from '../src/settings'

const win = window as unknown as Window & typeof globalThis
const storage = () => createStorage('request-conditions')
let conditions: Conditions | undefined
let nativeFetch: typeof fetch

const start = (onActive?: (names: string[]) => void) =>
  (conditions = createConditions(win, storage(), onActive))

beforeEach(() => {
  nativeFetch = win.fetch
  win.fetch = vi.fn<() => Promise<Response>>(() => Promise.resolve(new Response('real'))) as never
})

afterEach(() => {
  conditions?.dispose()
  conditions = undefined
  win.fetch = nativeFetch
  localStorage.clear()
})

describe('createConditions', () => {
  it('saves settings and applies them again', async () => {
    const onActive = vi.fn<(names: string[]) => void>()
    start(onActive)
    expect(onActive).toHaveBeenLastCalledWith([])
    conditions!.saveRule(cleanRule({ id: 'a', pattern: '/api', action: 'block' }))
    expect(onActive).toHaveBeenLastCalledWith(['1 rule'])
    conditions!.dispose()
    expect(await (await win.fetch('/api')).text()).toBe('real')

    start(onActive)
    expect(onActive).toHaveBeenLastCalledWith(['1 rule'])
    await expect(win.fetch('/api')).rejects.toThrow('Failed to fetch')
  })

  it('counts hits per rule', async () => {
    start()
    conditions!.saveRule(cleanRule({ id: 'a', pattern: '/api', action: 'block' }))
    await win.fetch('/api').catch(() => undefined)
    await win.fetch('/api').catch(() => undefined)
    await win.fetch('/other')
    expect(conditions!.hits()).toEqual({ a: 2 })
  })

  it('edits, moves and removes rules', () => {
    start()
    for (const id of ['a', 'b', 'c']) conditions!.saveRule(cleanRule({ id, pattern: id }))
    const ids = () => conditions!.settings().rules.map((rule) => rule.id + rule.pattern)
    conditions!.moveRule('c', -1)
    expect(ids()).toEqual(['aa', 'cc', 'bb'])
    conditions!.moveRule('a', -1)
    conditions!.moveRule('b', 1)
    expect(ids()).toEqual(['aa', 'cc', 'bb'])
    conditions!.saveRule(cleanRule({ id: 'c', pattern: 'x' }))
    conditions!.removeRule('a')
    expect(ids()).toEqual(['cx', 'bb'])
  })

  it('turns everything off with the master switch', async () => {
    const onActive = vi.fn<(names: string[]) => void>()
    start(onActive)
    conditions!.update({ preset: 'offline', userAgent: 'Test' })
    expect(onActive).toHaveBeenLastCalledWith(['Offline', 'User agent'])
    conditions!.update({ enabled: false })
    expect(onActive).toHaveBeenLastCalledWith([])
    expect(navigator.onLine).toBe(true)
    expect(navigator.userAgent).not.toBe('Test')
    expect(await (await win.fetch('/api')).text()).toBe('real')
  })

  it('reports offline and restores it', () => {
    const events: string[] = []
    const listen = (event: Event) => events.push(event.type)
    win.addEventListener('offline', listen)
    win.addEventListener('online', listen)
    start()
    conditions!.update({ preset: 'offline' })
    expect(navigator.onLine).toBe(false)
    conditions!.update({ reportOffline: false })
    expect(navigator.onLine).toBe(true)
    conditions!.update({ reportOffline: true })
    conditions!.dispose()
    expect(navigator.onLine).toBe(true)
    expect(events).toEqual(['offline', 'online', 'offline', 'online'])
    expect(Object.getOwnPropertyNames(navigator)).not.toContain('onLine')
    win.removeEventListener('offline', listen)
    win.removeEventListener('online', listen)
  })

  it('overrides and restores the user agent', () => {
    const real = navigator.userAgent
    start()
    conditions!.update({ userAgent: 'One' })
    conditions!.update({ userAgent: 'Mozilla/5.0 Two' })
    expect(navigator.userAgent).toBe('Mozilla/5.0 Two')
    expect(navigator.appVersion).toBe('5.0 Two')
    expect('userAgentData' in navigator).toBe(false)
    conditions!.dispose()
    expect(navigator.userAgent).toBe(real)
    expect(Object.getOwnPropertyNames(navigator)).not.toContain('appVersion')
  })

  it('ignores broken storage', () => {
    localStorage.setItem('hinano:request-conditions:settings', '{"rules":{},"preset":7')
    expect(start().settings()).toMatchObject({ preset: 'none', rules: [], enabled: true })
  })
})
