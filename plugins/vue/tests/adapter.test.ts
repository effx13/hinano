import { installHooks } from '@hinano/hooks'
import type { VueHookHandle } from '@hinano/hooks'
import { flattenTree } from '@hinano/inspector'
import { describe, expect, it } from 'vitest'
import { vueAdapter } from '../src/adapter'

describe('vue adapter', () => {
  it('reads the component tree, state and edits through the hook', async () => {
    const hook = installHooks({ include: ['vue'] }).vue as VueHookHandle
    const { createApp, defineComponent, h, nextTick, ref } = await import('vue')

    const Item = defineComponent({
      name: 'Item',
      props: { label: String },
      setup: (props) => () => h('li', props.label),
    })
    const List = defineComponent({
      name: 'List',
      setup() {
        const count = ref(2)
        return { count }
      },
      render() {
        return h(
          'ul',
          Array.from({ length: this.count }, (_, i) => h(Item, { key: i, label: `#${i}` })),
        )
      },
    })
    const root = document.createElement('div')
    document.body.append(root)
    createApp({ name: 'Root', render: () => h(List) }).mount(root)

    expect(hook.apps).toHaveLength(1)
    const adapter = vueAdapter(hook)
    const rows = flattenTree(adapter, new Map())
    expect(rows.map((row) => [adapter.name(row.node), row.depth, adapter.key?.(row.node)])).toEqual(
      [
        ['Root', 0, undefined],
        ['List', 1, undefined],
        ['Item', 2, 0],
        ['Item', 2, 1],
      ],
    )

    const list = rows[1]!.node
    const setup = adapter.sections(list).find((section) => section.title === 'Setup')!
    expect(setup.value).toEqual({ count: 2 })
    setup.edit!('count', 3)
    await nextTick()
    expect(root.querySelectorAll('li')).toHaveLength(3)
    expect(adapter.elements!(list)).toEqual([root.querySelector('ul')])
    expect(adapter.find!(root.querySelector('li')!)).toBe(adapter.children(list)[0])
    expect(adapter.sections(adapter.children(list)[1]!)[0]!.value).toEqual({ label: '#1' })
  })
})
