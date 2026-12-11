import type { PluginContext } from '@hinano/plugin-kit'
import { injectStyle } from '@hinano/plugin-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEarlyIssues, issuesPlugin } from '../src'

// The panel is imported on demand, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 30_000 })
const waitFor = (check: () => void) => vi.waitFor(check, 10_000)

const host = globalThis as { __HINANO_SHARED__?: object }

function fakeContext() {
  const root = document.createElement('div').attachShadow({ mode: 'open' })
  injectStyle(root, '')
  const setBadge = vi.fn<(value?: number) => void>()
  return {
    context: {
      ui: { root, setBadge, onVisibilityChange: () => () => {} },
    } as unknown as PluginContext,
    setBadge,
  }
}

function failImage(src: string) {
  const image = document.createElement('img')
  image.src = src
  document.body.append(image)
  image.dispatchEvent(new Event('error'))
  image.remove()
}

afterEach(() => {
  delete host.__HINANO_SHARED__
  document.body.replaceChildren()
})

describe('issuesPlugin', () => {
  it('is a default panel placed between Sources and Info', () => {
    expect(issuesPlugin()).toMatchObject({ id: 'issues', name: 'Issues', order: 57 })
    expect(issuesPlugin()).not.toBe(issuesPlugin())
  })

  it('counts issues on the tab badge without the panel being opened', async () => {
    const { context, setBadge } = fakeContext()
    const cleanup = issuesPlugin().setup!(context) as () => void
    expect(setBadge).not.toHaveBeenCalled()

    failImage('https://cdn.test/a.png')
    failImage('https://cdn.test/a.png')
    failImage('https://cdn.test/b.png')
    await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(2))

    cleanup()
    expect(setBadge).toHaveBeenLastCalledWith()
    failImage('https://cdn.test/c.png')
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(setBadge).toHaveBeenLastCalledWith()
  })

  it('lists what hinano.js buffered before it started, and hands the buffer back', async () => {
    const early = createEarlyIssues()
    host.__HINANO_SHARED__ = { issues: early }
    early.watch(true)
    failImage('https://cdn.test/early.png')
    expect(early.events).toHaveLength(1)

    const { context, setBadge } = fakeContext()
    const plugin = issuesPlugin()
    const cleanup = plugin.setup!(context) as () => void
    await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(1))
    expect(early.events).toHaveLength(0)

    failImage('https://cdn.test/live.png')
    await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(2))
    expect(early.events).toHaveLength(0)

    const container = document.createElement('div')
    context.ui.root.append(container)
    const unmount = plugin.render!(container, context) as () => void
    await waitFor(() => expect(container.textContent).toContain('<img> https://cdn.test/early.png'))
    unmount()

    cleanup()
    failImage('https://cdn.test/after.png')
    expect(early.events).toHaveLength(1)
    early.watch(false)
  })

  it('renders an empty panel when nothing happened', async () => {
    const { context, setBadge } = fakeContext()
    const plugin = issuesPlugin()
    const cleanup = plugin.setup!(context) as () => void
    const container = document.createElement('div')
    context.ui.root.append(container)
    const unmount = plugin.render!(container, context) as () => void
    await waitFor(() => expect(container.textContent).toContain('No issues'))
    expect(setBadge).not.toHaveBeenCalled()
    unmount()
    cleanup()
  })
})
