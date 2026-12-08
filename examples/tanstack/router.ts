import { createHashHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, RouterCore } from '@tanstack/router-core'
import type { GetStoreConfig, RouterWritableStore } from '@tanstack/router-core'
import { queryClient } from './queries'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A framework-free store config: plain values, recomputed on read.
const storeConfig: GetStoreConfig = () => ({
  createMutableStore<T>(initial: T): RouterWritableStore<T> {
    let value = initial
    return {
      get: () => value,
      set: (next: T | ((previous: T) => T)) => {
        value = typeof next === 'function' ? (next as (previous: T) => T)(value) : next
      },
    } as RouterWritableStore<T>
  },
  createReadonlyStore: (read) => ({ get: read }),
  batch: (fn) => fn(),
})

const rootRoute = new BaseRootRoute({})

const indexRoute = new BaseRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  loader: () => ({ title: 'Home' }),
})

const postsRoute = new BaseRoute({
  getParentRoute: () => rootRoute,
  path: 'posts',
  loader: () =>
    queryClient.ensureQueryData({
      queryKey: ['posts'],
      queryFn: async () => {
        await delay(300)
        return [
          { id: '1', title: 'Hello hinano' },
          { id: '2', title: 'Devtools on phones' },
        ]
      },
    }),
})

const postRoute = new BaseRoute({
  getParentRoute: () => postsRoute,
  path: '$postId',
  loader: async ({ params }) => {
    await delay(600)
    return { id: params.postId, body: `Post ${params.postId} body` }
  },
})

const slowRoute = new BaseRoute({
  getParentRoute: () => rootRoute,
  path: 'slow',
  loader: async () => {
    await delay(2500)
    return { loadedAt: new Date() }
  },
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  postsRoute.addChildren([postRoute]),
  slowRoute,
])

export const router = new RouterCore(
  { routeTree, history: createHashHistory(), defaultPreloadStaleTime: 0 },
  storeConfig,
)

export const links = [
  { label: 'Home', to: '/' },
  { label: 'Posts', to: '/posts' },
  { label: 'Post 2', to: '/posts/2' },
  { label: 'Slow', to: '/slow' },
]

export function startRouter(onChange: () => void) {
  router.history.subscribe(() => void router.load())
  for (const event of ['onBeforeLoad', 'onResolved'] as const) router.subscribe(event, onChange)
  void router.load()
}
