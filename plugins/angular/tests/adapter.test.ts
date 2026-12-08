import { flattenTree } from '@hinano/inspector'
import { describe, expect, it, vi } from 'vitest'
import { angularAdapter } from '../src/adapter'
import type { AngularDebug } from '../src/adapter'

const SIGNAL = Symbol('SIGNAL')

function signal<T>(initial: T) {
  let value = initial
  const read = () => value
  return Object.assign(read, { [SIGNAL]: true, set: (next: T) => (value = next) })
}

class AppComponent {
  static ɵcmp = { selectors: [['app-root']], inputs: {}, outputs: {} }
  title = 'Shop'
  open = signal(false)
  toggle() {}
}

class CartComponent {
  static ɵcmp = {
    selectors: [['app-cart']],
    inputs: { items: 'items' },
    outputs: { checkout: 'checkout' },
  }
  items = 2
  checkout = {}
}

describe('angular adapter', () => {
  it('builds the tree from window.ng and edits through change detection', () => {
    document.body.innerHTML = '<app-root><h1></h1><app-cart></app-cart></app-root>'
    const appHost = document.querySelector('app-root')!
    const cartHost = document.querySelector('app-cart')!
    const app = new AppComponent()
    const cart = new CartComponent()
    const hosts = new Map<object, Element>([
      [app, appHost],
      [cart, cartHost],
    ])
    const ng: AngularDebug = {
      getComponent: (element) => (element === appHost ? app : element === cartHost ? cart : null),
      getOwningComponent: (element) => (element === appHost ? null : app),
      getHostElement: (component) => hosts.get(component)!,
      getDirectives: () => [],
      applyChanges: vi.fn<(component: object) => void>(),
    }
    const win = { ng, document } as unknown as Window

    const adapter = angularAdapter(win)
    const rows = flattenTree(adapter, new Map())
    expect(
      rows.map((row) => [adapter.name(row.node), row.depth, adapter.badges!(row.node)[0]]),
    ).toEqual([
      ['AppComponent', 0, 'app-root'],
      ['CartComponent', 1, 'app-cart'],
    ])

    const [inputs, outputs] = [adapter.sections(cart)[0]!, adapter.sections(cart)[1]!]
    expect(inputs).toMatchObject({ title: 'Inputs', value: { items: 2 } })
    expect(outputs).toMatchObject({ title: 'Outputs', value: ['checkout'] })

    const properties = adapter.sections(app)[0]!
    expect(properties.value).toEqual({ title: 'Shop', open: false })
    properties.edit!('open', true)
    expect(app.open()).toBe(true)
    expect(ng.applyChanges).toHaveBeenCalledWith(app)
    expect(adapter.find!(document.querySelector('h1')!)).toBe(app)
  })

  it('explains when Angular is not in development mode', () => {
    const adapter = angularAdapter({ document } as unknown as Window)
    expect(adapter.roots()).toEqual([])
    expect(adapter.empty!.title).toBe('Angular is not in development mode')
  })
})
