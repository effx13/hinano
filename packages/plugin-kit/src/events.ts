/** A callback that receives an event payload. */
export type Listener<T> = (payload: T) => void

/** Typed event emitter returned by {@link createEmitter}. */
export interface Emitter<Events extends Record<string, unknown>> {
  /**
   * Listens for an event. Adding the same function twice for one type registers it once.
   *
   * @param type - Event name.
   * @param listener - Called with the payload on each emit.
   * @returns A function that removes the listener.
   */
  on<K extends keyof Events>(type: K, listener: Listener<Events[K]>): () => void
  /**
   * Listens for the next emit of an event only.
   *
   * @param type - Event name.
   * @param listener - Called once, then removed.
   * @returns A function that removes the listener before it fires.
   */
  once<K extends keyof Events>(type: K, listener: Listener<Events[K]>): () => void
  /**
   * Calls every listener of `type` synchronously, in the order they were added.
   *
   * @param type - Event name.
   * @param payload - Value passed to each listener.
   */
  emit<K extends keyof Events>(type: K, payload: Events[K]): void
  /** Removes all listeners of all types. Use it when the owner is disposed. */
  clear(): void
}

/**
 * Creates a small typed event emitter, for plugin-internal events that do not belong on the
 * shared {@link EventBus}.
 *
 * A listener that throws does not stop the others: the error is rethrown asynchronously so it
 * still reaches the console and error reporting.
 *
 * @returns A new emitter with no listeners.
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
  /** Returns the current value. */
  get(): T
  /**
   * Replaces the value and notifies subscribers synchronously. Values equal by `Object.is`
   * are ignored, so mutating an object in place and setting it again does not notify; set a
   * new object instead.
   *
   * @param next - The new value, or a function that derives it from the previous one.
   */
  set(next: T | ((previous: T) => T)): void
  /**
   * Calls `listener` with the new value after each change. It is not called with the current
   * value on subscribe.
   *
   * @returns A function that stops the notifications.
   */
  subscribe(listener: (value: T) => void): () => void
}

/**
 * Holds a value and notifies subscribers when it changes. Handy for vanilla plugins that need
 * a little reactive state shared between `setup` and `render`.
 *
 * @param initial - The starting value.
 * @returns A new state container.
 *
 * @remarks
 * Because a function argument to `set` is treated as an updater, store functions wrapped in
 * an object or use an updater that returns the function.
 *
 * @example
 * const filter = createState('')
 * const off = filter.subscribe((text) => renderRows(rows.filter((row) => row.includes(text))))
 * input.addEventListener('input', () => filter.set(input.value))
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
  /**
   * Registers a cleanup function. Falsy values are ignored, so the result of a call that may
   * or may not return a cleanup can be passed straight in.
   */
  add(dispose: (() => void) | void | undefined): void
  /**
   * Adds an event listener and registers its removal with the same options.
   *
   * @param target - A window, document, element or any other event target.
   * @param type - Event type.
   * @param listener - Event handler.
   * @param options - Passed to both `addEventListener` and `removeEventListener`.
   */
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
  /** Starts a `setInterval` and registers its `clearInterval`. */
  interval(callback: () => void, ms: number): void
  /** Starts a `setTimeout` and registers its `clearTimeout`. */
  timeout(callback: () => void, ms: number): void
  /**
   * Runs every registered cleanup in reverse order of registration and empties the bag.
   * Errors thrown by cleanups are swallowed so the rest still run. The bag can be reused
   * afterwards, and calling it again does nothing until new items are added.
   */
  dispose(): void
}

/**
 * Collects listeners, timers and cleanup functions so a plugin can tear everything down with
 * one `dispose()` call. Return `disposables.dispose` from `setup` or `render`.
 *
 * @returns An empty bag.
 *
 * @example
 * render(container, context) {
 *   const disposables = createDisposables()
 *   disposables.add(injectStyle(context.ui.root, css, context.ui.nonce))
 *   disposables.listen(window, 'resize', layout)
 *   disposables.interval(refresh, 1000)
 *   disposables.add(context.events.on('core.themeChanged', redraw))
 *   return disposables.dispose
 * }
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
