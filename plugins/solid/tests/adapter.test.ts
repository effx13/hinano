import { installHooks } from '@hinano/hooks'
import type { SolidDev, SolidHookHandle, SolidOwner } from '@hinano/hooks'
import { flattenTree } from '@hinano/inspector'
import { createComponent, createMemo, createSignal, DEV, For, getOwner } from 'solid-js'
import { createStore } from 'solid-js/store'
import { render } from 'solid-js/web'
import { describe, expect, it } from 'vitest'
import { solidAdapter } from '../src/adapter'

describe('solid adapter', () => {
  it('reads owners, signals and detached roots, and writes signals', () => {
    expect(DEV).toBeDefined()
    const hook = installHooks({ include: ['solid'] }).solid as SolidHookHandle
    hook.attach(DEV as unknown as SolidDev, getOwner() as SolidOwner | null)

    let setItems!: (items: string[]) => void
    function Item(props: { label: string }) {
      const element = document.createElement('li')
      element.textContent = props.label
      return element
    }
    function List() {
      const [count] = createSignal(1, { name: 'count' })
      const [items, set] = createSignal(['a', 'b'])
      setItems = set
      createStore({ open: true }, { name: 'ui' })
      createMemo(() => count() * 2, undefined, { name: 'double' })
      const list = document.createElement('ul')
      list.dataset.count = String(count())
      const rendered = createComponent(For, {
        get each() {
          return items()
        },
        children: (label: string) => createComponent(Item, { label }),
      })
      return [list, rendered]
    }
    function App() {
      return createComponent(List, {})
    }

    const root = document.createElement('div')
    document.body.append(root)
    render(() => createComponent(App, {}), root)

    const adapter = solidAdapter(hook)
    const names = () =>
      flattenTree(adapter, new Map()).map((row) => [adapter.name(row.node), row.depth])
    expect(names()).toEqual([
      ['Root', 0],
      ['App', 1],
      ['List', 2],
      ['For', 3],
    ])
    const items = () => flattenTree(adapter, new Map(), 'item').length
    expect(items()).toBe(2)
    setItems(['c'])
    expect(items()).toBe(1)

    const list = flattenTree(adapter, new Map())[2]!.node
    const sections = adapter.sections(list)
    const signals = sections.find((section) => section.title === 'Signals')!
    expect(signals.value).toMatchObject({ count: 1 })
    expect(sections.find((section) => section.title === 'Stores')!.value).toEqual({
      ui: { open: true },
    })
    expect(sections.find((section) => section.title === 'Memos')!.value).toEqual({ double: 2 })
    signals.edit!('count', 4)
    expect(adapter.sections(list).find((section) => section.title === 'Memos')!.value).toEqual({
      double: 8,
    })
    expect(adapter.elements!(list)[0]).toBe(root.querySelector('ul'))
  })
})
