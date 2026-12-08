import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazy, mountLazy } from '../src'

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const createContainer = () => document.body.appendChild(document.createElement('div'))

const statusOf = (container: HTMLElement) => container.querySelector('[role="status"]')

describe('lazy', () => {
  it('loads once and shares the promise', async () => {
    const load = vi.fn<() => Promise<string>>(async () => 'module')
    const get = lazy(load)

    const first = get()
    expect(get()).toBe(first)
    await expect(first).resolves.toBe('module')
    await expect(get()).resolves.toBe('module')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('tries again after a failed load', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue('module')
    const get = lazy(load)

    await expect(get()).rejects.toThrow('offline')
    await expect(get()).resolves.toBe('module')
    await expect(get()).resolves.toBe('module')
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('mountLazy', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('shows a loading status, then mounts and removes it', async () => {
    const element = createContainer()
    const pending = deferred<string>()
    const mount = vi.fn<(module: string) => void>()
    mountLazy(element, () => pending.promise, mount)

    expect(statusOf(element)?.textContent).toBe('Loading…')
    expect(mount).not.toHaveBeenCalled()

    pending.resolve('module')
    await flush()
    expect(mount).toHaveBeenCalledWith('module')
    expect(statusOf(element)).toBeNull()
  })

  it('calls the cleanup returned by mount on dispose', async () => {
    const element = createContainer()
    const cleanup = vi.fn<() => void>()
    const dispose = mountLazy(
      element,
      async () => 'module',
      () => cleanup,
    )
    await flush()

    expect(cleanup).not.toHaveBeenCalled()
    dispose()
    expect(cleanup).toHaveBeenCalledTimes(1)
  })

  it('does not mount when disposed before the module loads', async () => {
    const element = createContainer()
    const pending = deferred<string>()
    const mount = vi.fn<(module: string) => void>()
    const dispose = mountLazy(element, () => pending.promise, mount)

    dispose()
    expect(statusOf(element)).toBeNull()
    pending.resolve('module')
    await flush()
    expect(mount).not.toHaveBeenCalled()
  })

  it('does not show an error when disposed before the load fails', async () => {
    const element = createContainer()
    const pending = deferred<string>()
    const dispose = mountLazy(
      element,
      () => pending.promise,
      () => undefined,
    )

    dispose()
    pending.reject(new Error('offline'))
    await flush()
    expect(element.childElementCount).toBe(0)
  })

  it('shows the error with a retry button that tries again', async () => {
    const element = createContainer()
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue('module')
    const mount = vi.fn<(module: string) => void>()
    mountLazy(element, lazy(load), mount)
    await flush()

    const status = statusOf(element)!
    expect(status.textContent).toContain('Could not load this panel. offline')
    const retry = status.querySelector('button')!
    expect(retry.textContent).toBe('Try again')
    expect(mount).not.toHaveBeenCalled()

    retry.click()
    expect(statusOf(element)?.textContent).toBe('Loading…')
    await flush()
    expect(load).toHaveBeenCalledTimes(2)
    expect(mount).toHaveBeenCalledWith('module')
    expect(statusOf(element)).toBeNull()
  })

  it('shows non-Error rejections as text', async () => {
    const element = createContainer()
    mountLazy(
      element,
      () => Promise.reject('nope'),
      () => undefined,
    )
    await flush()
    expect(statusOf(element)?.textContent).toContain('Could not load this panel. nope')
  })
})
