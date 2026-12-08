import type { PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InspectorAdapter, InspectorSection } from '../src/adapter'
import { ComponentInspector } from '../src/panel'

interface Item {
  name: string
  children: Item[]
  state: Record<string, unknown>
  badges?: string[]
  key?: string
}

const item = (name: string, state: Record<string, unknown> = {}, ...children: Item[]): Item => ({
  name,
  state,
  children,
})

function fakeContext() {
  const send = vi.fn<(method: string, params: unknown) => Promise<unknown>>(async (method) =>
    method === 'Runtime.evaluate' ? { result: {} } : {},
  )
  const context = {
    session: { send, on: () => () => undefined },
    ui: { isActive: () => true, onVisibilityChange: () => () => undefined },
    commands: { has: () => false, execute: async () => undefined },
  }
  return context as unknown as PluginContext
}

function adapterOver(roots: Item[], extra: Partial<InspectorAdapter<Item>> = {}) {
  const edit = vi.fn<(node: string, key: string, value: unknown) => void>()
  const adapter: InspectorAdapter<Item> = {
    framework: 'Test',
    roots: () => roots,
    children: (node) => node.children,
    name: (node) => node.name,
    key: (node) => node.key,
    badges: (node) => node.badges ?? [],
    sections: (node): InspectorSection[] => [
      {
        title: 'State',
        value: node.state,
        edit: (key, value) => {
          edit(node.name, key, value)
          node.state[key] = value
        },
      },
    ],
    ...extra,
  }
  return { adapter, edit }
}

let host: HTMLDivElement
let dispose: (() => void) | undefined

function mount(adapter: InspectorAdapter<Item>) {
  host = document.createElement('div')
  document.body.append(host)
  dispose = render(() => <ComponentInspector adapter={adapter} context={fakeContext()} />, host)
}

const rows = () => [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')]
const detail = () => host.querySelector('.inspector-detail')!
const names = () => rows().map((row) => row.querySelector('.inspector-name')!.textContent)
const rowNamed = (name: string) =>
  rows().find((row) => row.querySelector('.inspector-name')!.textContent === name)!

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  dispose?.()
  dispose = undefined
  host.remove()
  vi.useRealTimers()
})

describe('ComponentInspector', () => {
  it('renders rows with keys and badges, opened three levels deep', () => {
    const deep = item('Path')
    const app = item(
      'App',
      {},
      item('Header', {}, item('Logo', {}, item('Svg', {}, deep))),
      item('Footer'),
    )
    app.children[1]!.badges = ['memo', 'Suspense']
    app.children[1]!.key = 'f1'
    const { adapter } = adapterOver([app])
    mount(adapter)

    expect(names()).toEqual(['App', 'Header', 'Logo', 'Svg', 'Footer'])
    const footer = rowNamed('Footer')
    expect(footer.querySelector('.inspector-key-badge')!.textContent).toBe('key=f1')
    expect([...footer.querySelectorAll('.inspector-badge')].map((el) => el.textContent)).toEqual([
      'memo',
      'Suspense',
    ])
    expect(rowNamed('Svg').getAttribute('aria-expanded')).toBe('false')
    expect(rowNamed('Footer').hasAttribute('aria-expanded')).toBe(false)

    rowNamed('Svg').querySelector('button')!.click()
    expect(names()).toContain('Path')
  })

  it('selects a row and shows its sections', () => {
    const app = item('App', { count: 1, label: 'hi' }, item('Child', { open: true }))
    const { adapter } = adapterOver([app])
    mount(adapter)

    expect(detail().textContent).toContain('Select a component')

    rowNamed('Child').click()
    expect(rowNamed('Child').getAttribute('aria-selected')).toBe('true')
    expect(rowNamed('App').getAttribute('aria-selected')).toBe('false')
    expect(detail().querySelector('.inspector-title')!.textContent).toBe('Child')
    expect(detail().querySelector('.section-title')!.textContent).toBe('State')
    expect(detail().querySelector('.inspector-key')!.textContent).toBe('open')
    expect(detail().querySelector<HTMLInputElement>('.inspector-check')!.checked).toBe(true)
  })

  it('edits primitives as the type of the old value', () => {
    const app = item('App', { count: 1, label: 'hi' })
    const { adapter, edit } = adapterOver([app])
    mount(adapter)
    rowNamed('App').click()

    const fields = [
      ...host.querySelectorAll<HTMLInputElement>('.inspector-detail .inspector-field'),
    ]
    expect(fields.map((field) => field.value)).toEqual(['1', 'hi'])

    fields[0]!.value = '2.5'
    fields[0]!.dispatchEvent(new Event('change'))
    expect(edit).toHaveBeenLastCalledWith('App', 'count', 2.5)

    fields[1]!.value = '42'
    fields[1]!.dispatchEvent(new Event('change'))
    expect(edit).toHaveBeenLastCalledWith('App', 'label', '42')

    fields[0]!.value = 'x'
    fields[0]!.dispatchEvent(new Event('change'))
    expect(edit).toHaveBeenCalledTimes(2)
    expect(host.querySelector('.inspector-error')!.textContent).toBe('count: Not a number')
  })

  it('narrows rows with the filter', () => {
    const app = item(
      'App',
      {},
      item('Header', {}, item('NavLink')),
      item('Footer', {}, item('Link')),
    )
    const { adapter } = adapterOver([app])
    mount(adapter)

    const filter = host.querySelector<HTMLInputElement>('input[type="search"]')!
    expect(filter.placeholder).toBe('Filter Test components')
    filter.value = 'link'
    filter.dispatchEvent(new Event('input'))
    expect(names()).toEqual(['NavLink', 'Link'])

    filter.value = 'nothing'
    filter.dispatchEvent(new Event('input'))
    expect(rows()).toHaveLength(0)
    expect(host.querySelector('.empty')).toBeNull()
  })

  it('re-renders on adapter updates and on the poll', () => {
    const app = item('App', { count: 1 })
    let listener: (() => void) | undefined
    const unsubscribe = vi.fn<() => void>()
    const { adapter } = adapterOver([app], {
      subscribe: (next) => {
        listener = next
        return unsubscribe
      },
    })
    mount(adapter)
    rowNamed('App').click()

    app.children.push(item('Late'))
    expect(names()).toEqual(['App'])
    listener!()
    expect(names()).toEqual(['App', 'Late'])

    app.state.count = 7
    app.children.push(item('Later'))
    vi.advanceTimersByTime(1000)
    expect(names()).toEqual(['App', 'Late', 'Later'])
    expect(host.querySelector<HTMLInputElement>('.inspector-field')!.value).toBe('7')

    dispose!()
    dispose = undefined
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('shows the empty state from the adapter', () => {
    const roots: Item[] = []
    const { adapter } = adapterOver(roots, {
      empty: { title: 'No widgets yet', description: 'Mount a widget first.' },
    })
    mount(adapter)

    expect(host.querySelector('.empty-title')!.textContent).toBe('No widgets yet')
    expect(host.querySelector('.empty .muted')!.textContent).toBe('Mount a widget first.')
    expect(rows()).toHaveLength(0)

    roots.push(item('App'))
    vi.advanceTimersByTime(1000)
    expect(names()).toEqual(['App'])
    expect(host.querySelector('.empty')).toBeNull()
  })

  it('falls back to a framework message without adapter.empty', () => {
    const { adapter } = adapterOver([])
    mount(adapter)
    expect(host.querySelector('.empty-title')!.textContent).toBe('No Test components on this page')
  })
})
