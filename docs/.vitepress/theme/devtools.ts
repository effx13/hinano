import type { HinanoInstance, HinanoOptions } from '@hinano/devtools'

declare global {
  interface Window {
    Hinano?: {
      init(options?: HinanoOptions): Promise<HinanoInstance>
    }
  }
}

export function startDevtools(isDark: boolean): Promise<HinanoInstance> {
  if (!window.Hinano) return Promise.reject(new Error('hinano.js did not load'))
  return window.Hinano.init({ theme: isDark ? 'dark' : 'light' })
}
