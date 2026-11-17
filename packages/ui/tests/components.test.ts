import { describe, expect, it } from 'vitest'
import { DataGrid } from '../src/data-grid'
import { functionSignature } from '../src/format'
import { JsonTree } from '../src/json-tree'
import { mountComponent } from '../src/mount'

describe('mountComponent', () => {
  it('renders and updates a component from plain JavaScript', async () => {
    const container = document.createElement('div')
    const tree = mountComponent(JsonTree, container, { value: { a: 1 } as unknown, expandDepth: 1 })

    expect(container.textContent).toContain('a: 1')

    tree.update({ value: { b: 'two' }, expandDepth: 1 })
    expect(container.textContent).toContain('b: "two"')

    tree.dispose()
    expect(container.textContent).toBe('')
  })

  it('sorts grid rows by column', () => {
    const container = document.createElement('div')
    const rows = [{ name: 'b' }, { name: 'a' }]
    mountComponent(DataGrid<{ name: string }>, container, {
      columns: [{ id: 'name', title: 'Name', value: (row) => row.name }],
      rows,
      rowKey: (row) => row.name,
    })

    const cells = () => Array.from(container.querySelectorAll('td')).map((td) => td.textContent)
    expect(cells()).toEqual(['b', 'a'])

    container.querySelector('th')!.click()
    expect(cells()).toEqual(['a', 'b'])
  })
})

describe('functionSignature', () => {
  it('summarises functions', () => {
    expect(functionSignature('function foo(a, b) { return a }')).toBe('foo(a, b)')
    expect(functionSignature('async (x) => x')).toBe('async (x) => {…}')
  })
})
