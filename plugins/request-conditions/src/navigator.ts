import { replaceProperty } from '@hinano/agent'
import type { Win } from './engine'

export interface NavigatorOverride {
  /** Reports the page as offline, with the matching `offline` or `online` event. */
  setOffline(offline: boolean): void
  /**
   * Overrides `navigator.userAgent` and `appVersion` and hides `userAgentData`, which would
   * give the real browser away. Restores them for an empty string.
   */
  setUserAgent(value: string): void
  dispose(): void
}

export function overrideNavigator(win: Win): NavigatorOverride {
  let restoreOnline: (() => void) | undefined
  const restoreAgent: (() => void)[] = []
  let agent = ''

  const setOffline = (offline: boolean) => {
    if (offline === !!restoreOnline) return
    const before = win.navigator.onLine
    if (offline) {
      restoreOnline = replaceProperty(win.navigator, 'onLine', false)
    } else {
      restoreOnline!()
      restoreOnline = undefined
    }
    const after = win.navigator.onLine
    if (before !== after) win.dispatchEvent(new win.Event(after ? 'online' : 'offline'))
  }

  const setUserAgent = (value: string) => {
    if (value === agent) return
    restoreAgent.splice(0).forEach((restore) => restore())
    agent = value
    if (!value) return
    const replace = (key: string, replacement: unknown) => {
      if (!(key in win.navigator)) return
      restoreAgent.push(replaceProperty(win.navigator, key as keyof Navigator, replacement))
    }
    replace('userAgent', value)
    replace('appVersion', value.replace(/^Mozilla\//, ''))
    replace('userAgentData', undefined)
  }

  return {
    setOffline,
    setUserAgent,
    dispose() {
      setOffline(false)
      setUserAgent('')
    },
  }
}
