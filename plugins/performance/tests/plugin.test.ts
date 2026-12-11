import type { PluginContext } from '@hinano/plugin-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { performancePlugin } from '../src'
import type { OwnActivity } from '../src'

const lazyMount = vi.hoisted(() =>
  vi.fn<(container: HTMLElement, context: unknown, own: unknown) => () => void>(() => () => {}),
)
vi.mock('../src/lazy', () => ({ mount: lazyMount }))

function fakeContext(open = false) {
  const listeners: Record<string, () => void> = {}
  const context = {
    ui: { isOpen: () => open },
    events: {
      on(type: string, listener: () => void) {
        listeners[type] = listener
        return () => delete listeners[type]
      },
    },
  } as unknown as PluginContext
  return { context, listeners }
}

async function ownOf(plugin: ReturnType<typeof performancePlugin>, context: PluginContext) {
  const unmount = plugin.render!(document.createElement('div'), context) as () => void
  await vi.waitFor(() => expect(lazyMount).toHaveBeenCalled())
  unmount()
  return lazyMount.mock.lastCall![2] as OwnActivity
}

afterEach(() => {
  vi.restoreAllMocks()
  lazyMount.mockClear()
  document.querySelector('hinano-devtools')?.remove()
})

describe('performancePlugin', () => {
  it('is a default panel placed between Sources and Issues', () => {
    expect(performancePlugin()).toMatchObject({ id: 'performance', name: 'Performance', order: 55 })
  })

  it('starts no frame loop, timer or observer until the tab is opened', () => {
    const frame = vi.spyOn(window, 'requestAnimationFrame')
    const interval = vi.spyOn(window, 'setInterval')
    const Observer = vi.fn<() => void>()
    vi.stubGlobal('PerformanceObserver', Observer)
    const { context } = fakeContext()
    const cleanup = performancePlugin().setup!(context) as () => void
    expect(frame).not.toHaveBeenCalled()
    expect(interval).not.toHaveBeenCalled()
    expect(Observer).not.toHaveBeenCalled()
    expect(lazyMount).not.toHaveBeenCalled()
    cleanup()
    vi.unstubAllGlobals()
  })

  it('notes the events hinano’s own UI received, and stops on cleanup', async () => {
    // happy-dom does not retarget events from a shadow root, so they are dispatched on the host.
    const host = document.createElement('hinano-devtools')
    document.documentElement.append(host)
    const { context } = fakeContext()
    const plugin = performancePlugin()
    const cleanup = plugin.setup!(context) as () => void

    const own = new Event('pointerdown', { bubbles: true })
    host.dispatchEvent(own)
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    host.dispatchEvent(new Event('mousemove', { bubbles: true }))
    const key = new Event('keydown', { bubbles: true })
    host.dispatchEvent(key)

    const activity = await ownOf(plugin, context)
    expect(activity.events).toEqual([own.timeStamp, key.timeStamp])
    expect(activity.since).toBe(Infinity)

    for (let i = 0; i < 250; i++) host.dispatchEvent(new Event('click'))
    expect(activity.events).toHaveLength(200)

    expect(activity.count).toBe(0)
    host.dispatchEvent(new Event('pointerup'))
    host.dispatchEvent(new Event('keyup'))
    expect(activity.count).toBe(2)

    cleanup()
    host.dispatchEvent(new Event('click'))
    expect(activity.events).toHaveLength(200)
  })

  it('remembers when the devtools window was first open', async () => {
    const closed = fakeContext()
    const plugin = performancePlugin()
    const cleanup = plugin.setup!(closed.context) as () => void
    const before = performance.now()
    closed.listeners['core.open']!()
    const first = (await ownOf(plugin, closed.context)).since
    expect(first).toBeGreaterThanOrEqual(before)
    closed.listeners['core.open']!()
    expect((await ownOf(plugin, closed.context)).since).toBe(first)
    cleanup()

    const opened = fakeContext(true)
    const other = performancePlugin()
    const stop = other.setup!(opened.context) as () => void
    expect((await ownOf(other, opened.context)).since).toBeLessThanOrEqual(performance.now())
    stop()
  })
})
