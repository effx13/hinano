import { describe, expect, it, vi } from 'vitest'
import { createOnlineManager } from '../src/online'

describe('online manager', () => {
  it('notifies listeners and dispatches window events on change', () => {
    const manager = createOnlineManager(window)
    const listener = vi.fn<(online: boolean) => void>()
    const offline = vi.fn<() => void>()
    window.addEventListener('offline', offline)
    const off = manager.subscribe(listener)

    expect(manager.isOnline()).toBe(true)
    manager.setOnline(false)
    manager.setOnline(false)

    expect(manager.isOnline()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(false)
    expect(offline).toHaveBeenCalledTimes(1)

    off()
    manager.setOnline(true)
    expect(listener).toHaveBeenCalledTimes(1)
    window.removeEventListener('offline', offline)
  })
})
