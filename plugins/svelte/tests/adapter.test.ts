import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { flattenTree } from '@hinano/inspector'
import { compile } from 'svelte/compiler'
import { afterAll, describe, expect, it } from 'vitest'
import { svelteAdapter } from '../src/adapter'

const dir = join(import.meta.dirname, '.compiled')
mkdirSync(dir, { recursive: true })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function component(name: string, source: string) {
  const { js } = compile(source, { dev: true, filename: `src/${name}.svelte`, generate: 'client' })
  writeFileSync(
    join(dir, `${name}.js`),
    js.code.replace(/from '\.\/(\w+)\.svelte'/g, "from './$1.js'"),
  )
}

describe('svelte adapter', () => {
  it('rebuilds the component tree from the page', async () => {
    component('Item', `<script>let { label } = $props()</script><li>{label}</li>`)
    component('Wrapper', `<script>let { children } = $props()</script>{@render children()}`)
    component(
      'App',
      `<script>
        import Item from './Item.svelte'
        import Wrapper from './Wrapper.svelte'
        let { title } = $props()
      </script>
      <main><h1>{title}</h1><Wrapper><ul>{#each ['a', 'b'] as label}<Item {label} />{/each}</ul></Wrapper></main>`,
    )
    const { mount } = await import('svelte')
    const App = (await import(join(dir, 'App.js'))).default
    const target = document.createElement('div')
    document.body.append(target)
    mount(App, { target, props: { title: 'Hello' } })

    const adapter = svelteAdapter(undefined)
    const rows = flattenTree(adapter, new Map())
    expect(rows.map((row) => [adapter.name(row.node), row.depth])).toEqual([
      ['App', 0],
      ['Wrapper', 1],
      ['Item', 2],
      ['Item', 2],
    ])
    const [app, , item] = rows.map((row) => row.node)
    expect(adapter.sections(app!)[0]!.value).toEqual({ title: 'Hello' })
    expect(adapter.sections(item!)[0]!.value).toEqual({ label: 'a' })
    expect(adapter.source!(app!)).toBe('src/App.svelte')
    expect(adapter.elements!(app!)).toEqual([target.querySelector('main')])
    expect(adapter.find!(target.querySelector('li')!)).toBe(item)
  })
})
