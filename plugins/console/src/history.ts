const HISTORY_KEY = 'hinano:history'
const HISTORY_LIMIT = 100

/**
 * Reads the saved prompt history. The stored value can be edited by the page, so anything
 * that is not an array of strings is dropped.
 *
 * @returns The most recent commands, oldest first. Never throws.
 */
export function readHistory(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    return Array.isArray(saved)
      ? saved.filter((item): item is string => typeof item === 'string').slice(-HISTORY_LIMIT)
      : []
  } catch {
    return []
  }
}

/**
 * Saves the prompt history, keeping the most recent commands.
 *
 * @param history - Commands, oldest first. Never throws when storage is full or blocked.
 */
export function writeHistory(history: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_LIMIT)))
  } catch {}
}
