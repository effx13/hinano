import { configureStore, createSlice } from '@reduxjs/toolkit'
import { devtools } from 'zustand/middleware'
import { createStore } from 'zustand/vanilla'

const counter = createSlice({
  name: 'counter',
  initialState: { value: 0 },
  reducers: {
    increment: (state) => {
      state.value += 1
    },
  },
})

const todos = createSlice({
  name: 'todos',
  initialState: [] as { id: number; text: string; done: boolean }[],
  reducers: {
    add: (state, action: { payload: string }) => {
      state.push({ id: state.length + 1, text: action.payload, done: false })
    },
  },
})

const store = configureStore({
  reducer: { counter: counter.reducer, todos: todos.reducer },
  devTools: { name: 'app' },
})

const bears = createStore<{ bears: number; add(): void }>()(
  devtools(
    (set) => ({ bears: 0, add: () => set((s) => ({ bears: s.bears + 1 }), false, 'bears/add') }),
    {
      name: 'bears',
      enabled: true,
    },
  ),
)

const $ = (id: string) => document.getElementById(id)!

function render() {
  const state = store.getState()
  $('count').textContent = String(state.counter.value)
  $('todos').replaceChildren(
    ...state.todos.map((todo) =>
      Object.assign(document.createElement('li'), { textContent: todo.text }),
    ),
  )
  $('bears').textContent = String(bears.getState().bears)
}

store.subscribe(render)
bears.subscribe(render)
render()

$('inc').addEventListener('click', () => store.dispatch(counter.actions.increment()))
$('add').addEventListener('click', () =>
  store.dispatch(todos.actions.add(`Todo ${store.getState().todos.length + 1}`)),
)
$('bear').addEventListener('click', () => bears.getState().add())
