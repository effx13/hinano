import { createStorage } from '@hinano/plugin-kit'
import type { PluginStorage } from '@hinano/plugin-kit'
import { cleanRecordings } from './steps'
import type { Recording, Step } from './types'

const KEY = 'recordings'
const MAX_RECORDINGS = 50
const MAX_LENGTH = 1_000_000

/**
 * Saves recordings, up to 50 and one million characters in all.
 *
 * @param storage - The plugin's storage.
 * @param list - Every recording to keep.
 * @returns A message for the user when they could not be saved.
 */
export function saveRecordings(storage: PluginStorage, list: Recording[]): string | undefined {
  if (list.length > MAX_RECORDINGS || JSON.stringify(list).length > MAX_LENGTH) {
    return 'Not saved: too many recordings. Delete some.'
  }
  storage.set(KEY, list)
  const saved = storage.get<unknown>(KEY, null)
  return JSON.stringify(saved) === JSON.stringify(list)
    ? undefined
    : 'Not saved: the browser storage is full or blocked.'
}

export const loadRecordings = (storage: PluginStorage): Recording[] =>
  cleanRecordings(storage.get<unknown>(KEY, []))

/** What has to survive a page load while recording or replaying. */
export type Session =
  | { kind: 'record'; at: number; steps: Step[]; secretNames?: string[] }
  | { kind: 'replay'; at: number; id: string; next: number; delay: number; skipped: number[] }

const MAX_AGE = { record: 600_000, replay: 60_000 }

/** Session storage for a recording or replay that continues on the next page. */
export function createSession() {
  let backend: Storage
  try {
    backend = window.sessionStorage
  } catch {
    return undefined
  }
  const storage = createStorage('recorder', backend)
  return {
    save: (session: Session) => storage.set('session', session),
    /** Reads the saved session once. It is gone afterwards. */
    take(): Session | undefined {
      const value = storage.get<Session | undefined>('session', undefined)
      storage.remove('session')
      const fresh = value && Date.now() - value.at < (MAX_AGE[value.kind] ?? 0)
      return fresh ? value : undefined
    },
  }
}
