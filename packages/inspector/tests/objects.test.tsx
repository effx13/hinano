import { createAgent, createObjectAccess } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InspectorAdapter } from '../src/adapter'
import { ComponentInspector } from '../src/panel'

interface Item {
  name: string
  element: Element
}

type Listener = (params: { nodeId: number }) => void

let agent: Agent | undefined
let dispose: (() => void) | undefined

afterEach(() => {
  dispose?.()
  agent?.dispose()
  agent = dispose = undefined
  document.body.replaceChildren()
})

function mount(withObjects = true) {
  const element = document.createElement('article')
  document.body.append(element)
  const node: Item = { name: 'Card', element }
  const adapter: InspectorAdapter<Item> = {
    framework: 'Test',
    roots: () => [node],
    children: () => [],
    name: (item) => item.name,
    sections: () => [],
    elements: (item) => [item.element],
    find: (target) => (target === element ? node : undefined),
  }
  const objects = createObjectAccess()
  const created = createAgent({ domains: [objects.domain] })
  agent = created
  const handed: unknown[] = []
  const listeners = new Map<string, Listener>()
  const send = vi.fn<(method: string, params: Record<string, unknown>) => Promise<unknown>>(
    async (method, params) => {
      if (method === 'DOM.requestNode') {
        handed.push(created.store.get(params.objectId as string))
        return { nodeId: 3 }
      }
      if (method === 'DOM.resolveNode') {
        return {
          object: { objectId: created.store.register(element, params.objectGroup as string) },
        }
      }
      return {}
    },
  )
  const execute = vi.fn<(id: string, objectId: string) => Promise<void>>(async (_id, objectId) => {
    handed.push(created.store.get(objectId))
  })
  const context = {
    session: {
      send,
      on(event: string, listener: Listener) {
        listeners.set(event, listener)
        return () => listeners.delete(event)
      },
    },
    ui: { isActive: () => true, onVisibilityChange: () => () => undefined },
    commands: { has: () => true, execute },
  } as unknown as PluginContext
  const host = document.createElement('div')
  document.body.append(host)
  dispose = render(
    () => (
      <ComponentInspector
        adapter={adapter}
        context={context}
        objects={withObjects ? objects : undefined}
      />
    ),
    host,
  )
  const methods = () => send.mock.calls.map(([method]) => method)
  return { host, element, send, execute, handed, listeners, methods, store: created.store }
}

const row = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="treeitem"]')!
const button = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('button')].find((item) => item.textContent?.includes(text))!

describe('ComponentInspector and the object store', () => {
  it('highlights and reveals elements without evaluating code or adding page globals', async () => {
    const { host, element, send, execute, handed, methods } = mount()
    const before = Object.getOwnPropertyNames(globalThis)
    const defined: PropertyKey[] = []
    const spy = vi.spyOn(Object, 'defineProperty')

    row(host).click()
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith('Overlay.highlightNode', { nodeId: 3 }),
    )
    button(host, 'Elements').click()
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))

    expect(handed).toEqual([element, element])
    expect(methods()).not.toContain('Runtime.evaluate')
    expect(methods()).not.toContain('Runtime.callFunctionOn')
    spy.mock.calls.forEach(([object, key]) => object === globalThis && defined.push(key))
    spy.mockRestore()
    expect(defined).toEqual([])
    expect(Object.getOwnPropertyNames(globalThis)).toEqual(before)
  })

  it('releases the ids it registered', async () => {
    const { host, send, execute, store } = mount()
    row(host).click()
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith('Overlay.highlightNode', { nodeId: 3 }),
    )
    button(host, 'Elements').click()
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    const ids = [
      send.mock.calls.find(([method]) => method === 'DOM.requestNode')![1].objectId as string,
      execute.mock.calls[0]![1],
    ]
    expect(ids.map((id) => store.has(id))).toEqual([false, false])
  })

  it('finds the picked component through the object store', async () => {
    const { host, listeners, methods } = mount()
    host.querySelector<HTMLButtonElement>('[aria-label="Pick a component on the page"]')!.click()
    await vi.waitFor(() => expect(methods()).toContain('Overlay.setInspectMode'))
    listeners.get('Overlay.inspectNodeRequested')!({ nodeId: 3 })
    await vi.waitFor(() => expect(row(host).getAttribute('aria-selected')).toBe('true'))
    expect(methods()).not.toContain('Runtime.callFunctionOn')
  })

  it('does nothing page-side without object access', async () => {
    const { host, execute, methods } = mount(false)
    row(host).click()
    button(host, 'Elements').click()
    await Promise.resolve()
    expect(execute).not.toHaveBeenCalled()
    expect(methods()).not.toContain('DOM.requestNode')
  })
})
