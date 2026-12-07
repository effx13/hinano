import { applyMiddleware, legacy_createStore as createStore } from 'redux'
import { describe, expect, it, vi } from 'vitest'
import { createStore as createZustand } from 'zustand/vanilla'
import { devtools } from 'zustand/middleware'
import { reduxHook } from '../src/redux'
import type { ReduxHookHandle } from '../src/redux'

function setup() {
  const target = {} as typeof globalThis & Record<string, any>
  const handle = reduxHook.install(target) as ReduxHookHandle
  vi.stubGlobal('__REDUX_DEVTOOLS_EXTENSION__', target.__REDUX_DEVTOOLS_EXTENSION__)
  vi.stubGlobal('__REDUX_DEVTOOLS_EXTENSION_COMPOSE__', target.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__)
  return { target, handle }
}

const counter = (state = 0, action: { type: string }) => (action.type === 'inc' ? state + 1 : state)

describe('redux hook', () => {
  it('stays out of the way of the real extension', () => {
    const target = { __REDUX_DEVTOOLS_EXTENSION__: () => undefined } as never
    expect(reduxHook.install(target)).toBeUndefined()
  })

  it('records a plain store and travels back in time', () => {
    const { target, handle } = setup()
    const store = createStore(counter, target.__REDUX_DEVTOOLS_EXTENSION__({ name: 'counter' }))
    store.dispatch({ type: 'inc' })
    store.dispatch({ type: 'inc' })

    const [recorded] = handle.stores
    expect(handle.detected()).toBe(true)
    expect(recorded!.name).toBe('counter')
    expect(recorded!.entries.map((entry) => entry.state)).toEqual([0, 1, 2])

    recorded!.jump(1)
    expect(store.getState()).toBe(1)
    expect(recorded!.entries).toHaveLength(3)

    recorded!.dispatch({ type: 'inc' })
    expect(store.getState()).toBe(2)
    expect(recorded!.entries).toHaveLength(4)
  })

  it('sits inside middleware when composed', () => {
    const { target, handle } = setup()
    const seen: string[] = []
    const thunk = () => (next: (action: unknown) => unknown) => (action: any) =>
      typeof action === 'function' ? action(next) : next(action)
    const compose = target.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__({ name: 'composed' })
    const store = createStore(counter, compose(applyMiddleware(thunk as never)))
    handle.subscribe((recorded) =>
      seen.push(String(recorded.entries[recorded.entries.length - 1]!.action.type)),
    )
    store.dispatch(((dispatch: (action: unknown) => void) => dispatch({ type: 'inc' })) as never)
    expect(seen).toEqual(['inc'])
    expect(store.getState()).toBe(1)
  })

  it('works with Redux Toolkit loaded after the hook', async () => {
    const { handle } = setup()
    const { configureStore, createSlice } = await import('@reduxjs/toolkit')
    const slice = createSlice({
      name: 'todos',
      initialState: [] as string[],
      reducers: { add: (state, action: { payload: string }) => void state.push(action.payload) },
    })
    const store = configureStore({ reducer: { todos: slice.reducer } })
    store.dispatch(slice.actions.add('milk'))

    const [recorded] = handle.stores
    expect(recorded!.entries[recorded!.entries.length - 1]!.action.type).toBe('todos/add')
    recorded!.jump(recorded!.entries[0]!.state)
    expect(store.getState().todos).toEqual([])
  })

  it('works with Zustand through connect()', () => {
    const { handle } = setup()
    const store = createZustand<{ count: number; inc(): void }>()(
      devtools(
        (set) => ({ count: 0, inc: () => set((s) => ({ count: s.count + 1 }), false, 'inc') }),
        {
          name: 'bears',
          enabled: true,
        },
      ),
    )
    store.getState().inc()

    const [recorded] = handle.stores
    expect(recorded!.kind).toBe('connection')
    expect(recorded!.name).toBe('bears')
    expect(recorded!.entries.map((entry) => entry.action.type)).toEqual(['@@INIT', 'inc'])

    recorded!.jump({ count: 0 })
    expect(store.getState().count).toBe(0)
    expect(recorded!.entries).toHaveLength(2)
  })

  it('pauses, caps and commits', () => {
    const { target, handle } = setup()
    const store = createStore(counter, target.__REDUX_DEVTOOLS_EXTENSION__({ maxAge: 3 }))
    for (let i = 0; i < 5; i++) store.dispatch({ type: 'inc' })
    const [recorded] = handle.stores
    expect(recorded!.entries.map((entry) => entry.state)).toEqual([0, 4, 5])

    recorded!.paused = true
    store.dispatch({ type: 'inc' })
    expect(recorded!.entries).toHaveLength(3)

    recorded!.commit()
    expect(recorded!.entries.map((entry) => entry.state)).toEqual([5])
  })
})
