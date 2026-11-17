export type Listener<T> = (payload: T) => void

/** Typed event emitter returned by {@link createEmitter}. */
export interface Emitter<Events extends Record<string, unknown>> {
  on<K extends keyof Events>(type: K, listener: Listener<Events[K]>): () => void
  once<K extends keyof Events>(type: K, listener: Listener<Events[K]>): () => void
  emit<K extends keyof Events>(type: K, payload: Events[K]): void
  clear(): void
}

/**
 * Creates a small typed event emitter. A listener that throws does not stop the others.
 *
 * @example
 * const emitter = createEmitter<{ change: number }>()
 * emitter.on('change', (value) => console.log(value))
 * emitter.emit('change', 1)
 */
export function createEmitter<Events extends Record<string, unknown>>(): Emitter<Events> {
  const listeners = new Map<keyof Events, Set<Listener<never>>>()
  const emitter: Emitter<Events> = {
    on(type, listener) {
      let set = listeners.get(type)
      if (!set) listeners.set(type, (set = new Set()))
      set.add(listener as Listener<never>)
      return () => set.delete(listener as Listener<never>)
    },
    once(type, listener) {
      const off = emitter.on(type, (payload) => {
        off()
        listener(payload)
      })
      return off
    },
    emit(type, payload) {
      listeners.get(type)?.forEach((listener) => {
        try {
          ;(listener as Listener<Events[typeof type]>)(payload)
        } catch (error) {
          setTimeout(() => {
            throw error
          })
        }
      })
    },
    clear() {
      listeners.clear()
    },
  }
  return emitter
}

/** A value with change notifications, returned by {@link createState}. */
export interface State<T> {
  get(): T
  set(next: T | ((previous: T) => T)): void
  subscribe(listener: (value: T) => void): () => void
}

/**
 * Holds a value and notifies subscribers when it changes. Handy for vanilla plugins that
 * need a little reactive state.
 */
export function createState<T>(initial: T): State<T> {
  let value = initial
  const listeners = new Set<(value: T) => void>()
  return {
    get: () => value,
    set(next) {
      const resolved = typeof next === 'function' ? (next as (previous: T) => T)(value) : next
      if (Object.is(resolved, value)) return
      value = resolved
      listeners.forEach((listener) => listener(value))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** A bag of cleanups returned by {@link createDisposables}. */
export interface Disposables {
  add(dispose: (() => void) | void | undefined): void
  listen<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    listener: (event: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean,
  ): void
  listen<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    listener: (event: DocumentEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean,
  ): void
  listen(
    target: EventTarget,
    type: string,
    listener: (event: Event) => void,
    options?: AddEventListenerOptions | boolean,
  ): void
  interval(callback: () => void, ms: number): void
  timeout(callback: () => void, ms: number): void
  dispose(): void
}

/**
 * Collects listeners, timers and cleanup functions so a plugin can tear everything down
 * with one `dispose()` call.
 */
export function createDisposables(): Disposables {
  const items: Array<() => void> = []
  return {
    add(dispose) {
      if (dispose) items.push(dispose)
    },
    listen(
      target: EventTarget,
      type: string,
      listener: (event: never) => void,
      options?: AddEventListenerOptions | boolean,
    ) {
      target.addEventListener(type, listener as EventListener, options)
      items.push(() => target.removeEventListener(type, listener as EventListener, options))
    },
    interval(callback, ms) {
      const id = setInterval(callback, ms)
      items.push(() => clearInterval(id))
    },
    timeout(callback, ms) {
      const id = setTimeout(callback, ms)
      items.push(() => clearTimeout(id))
    },
    dispose() {
      items
        .splice(0)
        .reverse()
        .forEach((dispose) => {
          try {
            dispose()
          } catch {}
        })
    },
  }
}
