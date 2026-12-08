// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'
import { HinanoDevtools } from '../src/devtools'

const mount = vi.fn<(options: Record<string, unknown>) => () => void>(() => () => undefined)

vi.mock('@hinano/devtools', () => ({ mount: (options: Record<string, unknown>) => mount(options) }))

afterEach(() => mount.mockClear())

async function render(props: Record<string, unknown>) {
  const app = createApp({ render: () => h(HinanoDevtools, props) })
  app.mount(document.createElement('div'))
  await vi.waitFor(() => expect(mount).toHaveBeenCalledOnce())
  app.unmount()
  return mount.mock.calls[0]![0]
}

describe('HinanoDevtools props', () => {
  it('passes every init option through', async () => {
    const container = document.createElement('section')
    const plugins = [{ id: 'x', name: 'X' }]
    const manifests = [{ id: 'react', name: 'React' }]

    const options = await render({
      defaultOpen: true,
      theme: 'dark',
      plugins,
      nonce: 'abc',
      container,
      hooks: false,
      defaults: false,
      manifests,
      pluginBaseUrl: '/plugins/',
    })

    expect(options).toEqual({
      defaultOpen: true,
      theme: 'dark',
      plugins,
      nonce: 'abc',
      container,
      hooks: false,
      defaults: false,
      manifests,
      pluginBaseUrl: '/plugins/',
    })
    expect(options.container).toBe(container)
  })

  it('leaves out props that were not set, so defaults apply', async () => {
    expect(await render({})).toEqual({})
    mount.mockClear()
    expect(await render({ hooks: false })).toEqual({ hooks: false })
  })
})
