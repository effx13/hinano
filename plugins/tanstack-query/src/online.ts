import type { OnlineManager } from './types'

// Stands in for the page's `onlineManager` when only a QueryClient is known. Query's default
// online manager follows the window's online/offline events, so toggling dispatches those.
export function createOnlineManager(win: Window = window): OnlineManager {
  let online = win.navigator.onLine !== false
  const listeners = new Set<(online: boolean) => void>()

  const setOnline = (next: boolean) => {
    if (next === online) return
    online = next
    listeners.forEach((listener) => listener(online))
    win.dispatchEvent(new Event(online ? 'online' : 'offline'))
  }

  return {
    isOnline: () => online,
    setOnline,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  } as Partial<OnlineManager> as OnlineManager
}
