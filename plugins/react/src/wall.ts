export interface WallMessage {
  event: string
  payload: unknown
}

/** The transport a React DevTools bridge sends its messages over. */
export interface Wall {
  listen(listener: (message: WallMessage) => void): () => void
  send(event: string, payload: unknown): void
}

export interface WallPair {
  frontend: Wall
  backend: Wall
  close(): void
}

type Clone = (value: unknown) => unknown

function cloner(realm: Window): Clone {
  const clone = (realm as Window & { structuredClone?: (value: unknown) => unknown })
    .structuredClone
  if (typeof clone !== 'function') return (value) => value

  return (value) => {
    try {
      return clone.call(realm, value)
    } catch {
      return value
    }
  }
}

/**
 * Connects a DevTools frontend and backend that live in different windows of the same
 * origin. Messages are delivered asynchronously and copied into the receiving window's
 * realm, the same way `postMessage` would.
 */
export function createWallPair(frontendRealm: Window, backendRealm: Window): WallPair {
  type Listener = (message: WallMessage) => void

  const listeners = { frontend: new Set<Listener>(), backend: new Set<Listener>() }
  const clones = { frontend: cloner(frontendRealm), backend: cloner(backendRealm) }
  let open = true

  const wall = (own: 'frontend' | 'backend', other: 'frontend' | 'backend'): Wall => ({
    listen(listener) {
      listeners[own].add(listener)
      return () => listeners[own].delete(listener)
    },
    send(event, payload) {
      if (!open) return
      queueMicrotask(() => {
        if (!open) return
        const message = { event, payload: clones[other](payload) }
        listeners[other].forEach((listener) => listener(message))
      })
    },
  })

  return {
    frontend: wall('frontend', 'backend'),
    backend: wall('backend', 'frontend'),
    close() {
      open = false
      listeners.frontend.clear()
      listeners.backend.clear()
    },
  }
}
