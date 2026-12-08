import type { HookDefinition, HookHandle } from './types'

const EXTENSION = '__REDUX_DEVTOOLS_EXTENSION__'
const COMPOSE = '__REDUX_DEVTOOLS_EXTENSION_COMPOSE__'
const JUMP = '@@hinano/JUMP'

/** One recorded step of a store: the action and the state right after it. */
export interface ReduxEntry {
  /** The dispatched action. The first entry is a synthetic `{ type: '@@INIT' }`. */
  readonly action: { type?: unknown } & Record<string, unknown>
  /** State after the action. Kept by reference, so it is only as immutable as the app keeps it. */
  readonly state: unknown
  /** `Date.now()` when the action was recorded. */
  readonly time: number
}

/**
 * A store seen by the Redux hook. Redux stores built with the devtools enhancer and
 * libraries that talk to the Redux DevTools extension through `connect()`, such as Zustand's
 * `devtools` middleware, Jotai, MobX-State-Tree or NgRx, all show up as one of these.
 */
export interface ReduxStore {
  /** Unique id, in creation order. */
  readonly id: number
  /** The `name` option the app gave, or a generated one. */
  readonly name: string
  /** `store` for the Redux enhancer, `connection` for `connect()` users. */
  readonly kind: 'store' | 'connection'
  /** Recorded steps, oldest first. Capped at the `maxAge` option (50 by default). */
  readonly entries: ReduxEntry[]
  /** While `true`, new actions are not recorded. */
  paused: boolean
  /**
   * Replaces the app's state with an earlier one without recording it. For `connect()`
   * users the state travels as JSON, so values JSON cannot hold are lost.
   */
  jump(state: unknown): void
  /** Dispatches an action to the store, which records it like any other. */
  dispatch(action: { type: unknown }): void
  /** Forgets every entry but the latest, which becomes the new starting point. */
  commit(): void
}

/** Handle of the `redux` early hook, from `context.hook('redux')`. */
export interface ReduxHookHandle extends HookHandle {
  /** Every store seen so far, in creation order. */
  readonly stores: readonly ReduxStore[]
  /**
   * Calls `listener` whenever a store is created or records something.
   *
   * @returns A function that removes the listener.
   */
  subscribe(listener: (store: ReduxStore) => void): () => void
}

type Options = { name?: string; maxAge?: number } | undefined
type Reducer = (state: unknown, action: { type?: unknown; state?: unknown }) => unknown
type Store = {
  dispatch(action: unknown): unknown
  getState(): unknown
  replaceReducer(reducer: Reducer): void
}
type CreateStore = (reducer: Reducer, ...rest: unknown[]) => Store
type Enhancer = (createStore: CreateStore) => CreateStore

const lift =
  (reducer: Reducer): Reducer =>
  (state, action) =>
    action?.type === JUMP ? action.state : reducer(state, action)

export const reduxHook: HookDefinition<ReduxHookHandle> = {
  id: 'redux',
  install(target) {
    const host = target as unknown as Record<string, unknown>
    if (host[EXTENSION]) return undefined

    const stores: ReduxStore[] = []
    const listeners = new Set<(store: ReduxStore) => void>()
    const notify = (store: ReduxStore) =>
      listeners.forEach((listener) => {
        try {
          listener(store)
        } catch {}
      })

    const create = (
      options: Options,
      kind: ReduxStore['kind'],
      jump: (state: unknown) => void,
      dispatch: (action: { type: unknown }) => void,
    ) => {
      const id = stores.length + 1
      const store: ReduxStore = {
        id,
        name: options?.name || `${kind === 'store' ? 'Redux' : 'Store'} ${id}`,
        kind,
        entries: [],
        paused: false,
        jump,
        dispatch,
        commit() {
          store.entries.splice(0, store.entries.length - 1)
          notify(store)
        },
      }
      stores.push(store)
      return [store, options?.maxAge || 50] as const
    }

    const record = (store: ReduxStore, max: number, action: unknown, state: unknown) => {
      if (store.paused && store.entries.length) return
      const entries = store.entries
      entries.push({
        action: (typeof action === 'object' && action ? action : { type: action }) as never,
        state,
        time: Date.now(),
      })
      if (entries.length > max) entries.splice(1, entries.length - max)
      notify(store)
    }

    const enhancer =
      (options?: Options): Enhancer =>
      (createStore) =>
      (reducer, ...rest) => {
        const inner = createStore(lift(reducer), ...rest)
        const wrapped: Store = {
          ...inner,
          dispatch(action) {
            const result = inner.dispatch(action)
            record(store, max, action, inner.getState())
            return result
          },
          replaceReducer: (next) => inner.replaceReducer(lift(next)),
        }
        const [store, max] = create(
          options,
          'store',
          (state) => inner.dispatch({ type: JUMP, state }),
          (action) => wrapped.dispatch(action),
        )
        record(store, max, { type: '@@INIT' }, inner.getState())
        return wrapped
      }

    const connect = (options?: Options) => {
      const subscribers = new Set<(message: unknown) => void>()
      const send = (message: unknown) => subscribers.forEach((listener) => listener(message))
      const [store, max] = create(
        options,
        'connection',
        (state) =>
          send({
            type: 'DISPATCH',
            payload: { type: 'JUMP_TO_STATE' },
            state: JSON.stringify(state),
          }),
        (action) => send({ type: 'ACTION', payload: JSON.stringify(action) }),
      )
      return {
        init(state: unknown) {
          store.entries.length = 0
          record(store, max, { type: '@@INIT' }, state)
        },
        send: (action: unknown, state: unknown) => record(store, max, action, state),
        subscribe(listener: (message: unknown) => void) {
          subscribers.add(listener)
          return () => subscribers.delete(listener)
        },
        unsubscribe: () => subscribers.clear(),
        error() {},
      }
    }

    const compose =
      (options?: Options) =>
      (...funcs: Enhancer[]): Enhancer =>
      (createStore) =>
        funcs.reduceRight((composed, enhance) => enhance(composed), enhancer(options)(createStore))

    host[EXTENSION] = Object.assign(enhancer, {
      connect,
      disconnect() {},
      send() {},
      listen() {},
      open() {},
      notifyErrors() {},
    })
    host[COMPOSE] = (...funcs: unknown[]) => {
      if (!funcs.length) return enhancer()
      if (funcs.length === 1 && typeof funcs[0] === 'object') return compose(funcs[0] as Options)
      return compose()(...(funcs as Enhancer[]))
    }

    return {
      stores,
      detected: () => stores.length > 0,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  },
}
