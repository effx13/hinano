import { MutationObserver, QueryClient, QueryObserver, onlineManager } from '@tanstack/query-core'
import type { QueryObserverOptions } from '@tanstack/query-core'

export const queryClient = new QueryClient()
queryClient.mount()

// The convention TanStack Query's browser extension uses, which hinano reads too.
;(window as unknown as Record<string, unknown>).__TANSTACK_QUERY_CLIENT__ = queryClient
// For the e2e checks.
;(window as unknown as Record<string, unknown>).__example = { QueryClient, onlineManager }

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const todos = ['Write the plugin', 'Test on a phone']
let statsFetches = 0

const queries: Record<string, QueryObserverOptions> = {
  todos: {
    queryKey: ['todos'],
    queryFn: async () => {
      await delay(200)
      return [...todos]
    },
    staleTime: 10_000,
  },
  stats: {
    queryKey: ['stats'],
    queryFn: async () => {
      await delay(100)
      statsFetches += 1
      return { fetches: statsFetches, at: new Date() }
    },
    staleTime: Infinity,
  },
  user: {
    queryKey: ['user', 42],
    queryFn: async () => {
      await delay(3000)
      return { id: 42, name: 'Ada', roles: new Set(['admin']) }
    },
  },
  failing: {
    queryKey: ['failing'],
    queryFn: async () => {
      await delay(150)
      throw new Error('Server said no')
    },
    retry: false,
  },
}

function summary(data: unknown): string {
  if (Array.isArray(data)) return `${data.length} items`
  if (data && typeof data === 'object' && 'fetches' in data) return `fetched ${data.fetches} times`
  if (data && typeof data === 'object' && 'name' in data) return String(data.name)
  return ''
}

export function startQueries(list: HTMLElement, todoList: HTMLElement, addButton: HTMLElement) {
  for (const [name, options] of Object.entries(queries)) {
    const item = document.createElement('li')
    item.dataset.query = name
    list.appendChild(item)

    const observer = new QueryObserver(queryClient, options)
    observer.subscribe((result) => {
      const error = result.error ? ` · ${result.error.message}` : ''
      item.textContent = `${name}: ${result.status} · ${result.fetchStatus} ${summary(result.data)}${error}`
      if (name === 'todos' && Array.isArray(result.data)) {
        todoList.replaceChildren(
          ...result.data.map((text: string) =>
            Object.assign(document.createElement('li'), { textContent: text }),
          ),
        )
      }
    })
  }

  const addTodo = new MutationObserver(queryClient, {
    mutationKey: ['addTodo'],
    mutationFn: async (text: string) => {
      await delay(500)
      todos.push(text)
      return text
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['todos'] }),
  })
  addButton.addEventListener('click', () => void addTodo.mutate(`Todo ${todos.length + 1}`))
}
