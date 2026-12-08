import { installHooks } from '@hinano/hooks'
import type { PreactHookHandle } from '@hinano/hooks'
import { flattenTree } from '@hinano/inspector'
import { describe, expect, it } from 'vitest'
import { preactAdapter } from '../src/adapter'

describe('preact adapter', () => {
  it('reads the tree, props and hooks, and edits state', async () => {
    const hook = installHooks({ include: ['preact'] }).preact as PreactHookHandle
    const { Component, Fragment, h, render } = await import('preact')
    const { useMemo, useReducer, useState } = await import('preact/hooks')
    await import('preact/devtools')

    const Item = (props: { label: string }) => h('li', null, props.label)
    function Counter() {
      const [count, setCount] = useState(1)
      const [steps] = useReducer((total: number, step: number) => total + step, 10)
      const double = useMemo(() => count * 2, [count])
      return h(Fragment, null, [
        h('p', { onClick: () => setCount(count + 1) }, `${count} ${steps} ${double}`),
        h('ul', null, [h(Item, { key: 'a', label: 'A' }), h(Item, { key: 'b', label: 'B' })]),
      ])
    }
    class App extends Component<object, { title: string }> {
      override state = { title: 'hi' }
      render() {
        return h('main', null, [h('h1', null, this.state.title), h(Counter, null)])
      }
    }

    const root = document.createElement('div')
    document.body.append(root)
    render(h(App, null), root)

    expect(hook.renderers).toHaveLength(1)
    expect(hook.containers).toEqual([root])
    const adapter = preactAdapter(hook)
    const rows = flattenTree(adapter, new Map())
    expect(rows.map((row) => [adapter.name(row.node), row.depth, adapter.key?.(row.node)])).toEqual(
      [
        ['App', 0, undefined],
        ['Counter', 1, undefined],
        ['Item', 2, 'a'],
        ['Item', 2, 'b'],
      ],
    )

    const app = rows[0]!.node
    expect(adapter.elements!(app)).toEqual([root.querySelector('main')])
    adapter.sections(app).find((section) => section.title === 'State')!.edit!('title', 'hello')

    const counter = rows[1]!.node
    const sections = adapter.sections(counter)
    const state = sections.find((section) => section.title === 'State hooks')!
    expect(state.value).toEqual({ '#0': 1, '#1': 10 })
    expect(sections.find((section) => section.title === 'Memos and refs')!.value).toEqual({
      '#2': 2,
    })
    state.edit!('#0', 5)
    state.edit!('#1', 7)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(root.querySelector('h1')!.textContent).toBe('hello')
    expect(root.querySelector('p')!.textContent).toBe('5 7 10')
  })

  it('finds roots without preact/devtools by scanning', async () => {
    const { h, render } = await import('preact')
    const Widget = () => h('span', null, 'w')
    const root = document.createElement('section')
    document.body.append(root)
    render(h(Widget, null), root)
    const adapter = preactAdapter(undefined)
    expect(adapter.roots().map((node) => adapter.name(node))).toContain('Widget')
  })
})
