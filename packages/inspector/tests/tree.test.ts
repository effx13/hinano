import { describe, expect, it } from 'vitest'
import type { InspectorAdapter } from '../src/adapter'
import { flattenTree, parseLike, pathTo } from '../src/tree'

interface Item {
  name: string
  children: Item[]
}

const item = (name: string, ...children: Item[]): Item => ({ name, children })
const tree = item('App', item('Header', item('Logo', item('Svg', item('Path')))), item('Footer'))

const adapter: InspectorAdapter<Item> = {
  framework: 'Test',
  roots: () => [tree],
  children: (node) => node.children,
  name: (node) => node.name,
  sections: () => [],
}

describe('component tree', () => {
  it('opens three levels by default and remembers toggles', () => {
    const names = (toggled = new Map()) => flattenTree(adapter, toggled).map((row) => row.node.name)
    expect(names()).toEqual(['App', 'Header', 'Logo', 'Svg', 'Footer'])
    const svg = tree.children[0]!.children[0]!.children[0]
    expect(names(new Map([[svg, true]]))).toContain('Path')
    expect(names(new Map([[tree, false]]))).toEqual(['App'])
  })

  it('filters flat and finds paths', () => {
    expect(
      flattenTree(adapter, new Map(), 'path').map((row) => [row.node.name, row.depth]),
    ).toEqual([['Path', 0]])
    expect(pathTo(adapter, tree.children[1])?.map((node) => (node as Item).name)).toEqual([
      'App',
      'Footer',
    ])
    expect(pathTo(adapter, item('nowhere'))).toBeUndefined()
  })

  it('parses edits as the old type', () => {
    expect(parseLike(1, '2.5')).toBe(2.5)
    expect(() => parseLike(1, 'x')).toThrow('Not a number')
    expect(parseLike(false, 'true')).toBe(true)
    expect(parseLike('a', '3')).toBe('3')
  })
})
