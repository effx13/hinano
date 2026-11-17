import { createContext, memo, StrictMode, useContext, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

const ThemeContext = createContext('light')

const TodoItem = memo(function TodoItem({ todo, onToggle }) {
  return (
    <li>
      <label>
        <input type="checkbox" checked={todo.done} onChange={() => onToggle(todo.id)} />{' '}
        {todo.text}
      </label>
    </li>
  )
})

function TodoList({ todos, onToggle }) {
  return (
    <ul>
      {todos.map((todo) => (
        <TodoItem key={todo.id} todo={todo} onToggle={onToggle} />
      ))}
    </ul>
  )
}

function Counter({ label }) {
  const [count, setCount] = useState(0)
  const theme = useContext(ThemeContext)

  return (
    <button id="increment" className={theme} onClick={() => setCount((value) => value + 1)}>
      {label}: {count}
    </button>
  )
}

function DoneCount({ todos }) {
  const done = todos.filter((todo) => todo.done).length

  useEffect(() => {
    document.title = `${done}/${todos.length} done`
  }, [done, todos.length])

  return (
    <p>
      {done} of {todos.length} done
    </p>
  )
}

function App() {
  const [theme, setTheme] = useState('light')
  const [todos, setTodos] = useState([
    { id: 1, text: 'Load noah before React', done: true },
    { id: 2, text: 'Open the React tab', done: false },
    { id: 3, text: 'Record a profile', done: false },
  ])

  const toggle = (id) =>
    setTodos((list) => list.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo)))

  return (
    <ThemeContext.Provider value={theme}>
      <main className={theme}>
        <h1>React example</h1>
        <Counter label="Count" />{' '}
        <button id="theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
          Theme: {theme}
        </button>
        <TodoList todos={todos} onToggle={toggle} />
        <DoneCount todos={todos} />
      </main>
    </ThemeContext.Provider>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
