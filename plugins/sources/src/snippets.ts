import type { RemoteObject } from '@hinano/protocol'

/** A saved piece of code from the Snippets section of the Sources panel. */
export interface Snippet {
  /** Stable identifier, unique among the saved snippets. */
  id: string
  /** Name shown in the tree, unique among the saved snippets. */
  name: string
  /** Source code, run as a script in the page. */
  code: string
}

/**
 * Operations on the saved snippets. Names, new snippets and deletions are written to storage
 * right away, code a moment after the last edit.
 */
export interface SnippetStore {
  /** The snippets in creation order. Returns a new array each call. */
  list(): Snippet[]
  /** Adds an empty snippet with a free name such as `Snippet #2` and returns it. */
  create(): Snippet
  /** Renames a snippet, adding a `#n` suffix when the name is taken, and returns the final name. */
  rename(id: string, name: string): string
  /**
   * Replaces the code of a snippet. Unknown ids are ignored. The change is in {@link
   * SnippetStore.list} at once and written {@link SAVE_DELAY} ms after the last call, or
   * earlier by {@link SnippetStore.flush}, or when the page is hidden or closed.
   */
  save(id: string, code: string): void
  /** Deletes a snippet. Unknown ids are ignored. */
  remove(id: string): void
  /** Writes code that is waiting to be saved. Call it when an editor loses focus or closes. */
  flush(): void
  /**
   * Calls `listener` after another tab changed the saved snippets and they were merged into
   * this store. Returns a function that stops it.
   */
  subscribe(listener: () => void): () => void
}

/** `localStorage` key the snippets are saved under, as a JSON array. */
export const SNIPPETS_KEY = 'hinano:snippets'

/** Iteration counts offered by the Benchmark button. */
export const BENCHMARK_RUNS = [100, 1000, 10000] as const

/**
 * Returns `name` (trimmed, `Snippet` when empty) if no other snippet uses it, otherwise the first
 * free `name #n` starting at 2.
 *
 * @example
 * uniqueName('Snippet', ['Snippet']) // 'Snippet #2'
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  const base = name.trim() || 'Snippet'
  let candidate = base
  for (let n = 2; taken.includes(candidate); n++) candidate = `${base} #${n}`
  return candidate
}

function isSnippet(value: unknown): value is Snippet {
  const item = value as Snippet
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.code === 'string'
  )
}

/** Milliseconds between the last edit of a snippet's code and writing it to storage. */
export const SAVE_DELAY = 400

interface Edit {
  name?: string
  code?: string
}

/**
 * Creates a {@link SnippetStore} backed by `localStorage` under {@link SNIPPETS_KEY}.
 *
 * Several tabs can share the snippets: before each write the store reads what is saved and
 * applies only its own changes to it, by snippet id, and it follows the `storage` event while
 * someone is subscribed. A snippet deleted in another tab stays deleted.
 *
 * Storage that is missing, full, blocked or holding invalid JSON never throws: the snippets are
 * then kept in memory for the life of the store, and entries that are not snippets are dropped.
 *
 * @param storage - Returns the storage to use, called on each access because reading
 * `localStorage` itself can throw.
 * @param win - Window whose `storage`, `pagehide` and `visibilitychange` events are followed.
 * @returns The store.
 *
 * @example
 * const store = createSnippetStore()
 * const snippet = store.create()
 * store.save(snippet.id, 'console.log(1)')
 * store.flush()
 */
export function createSnippetStore(
  storage: () => Storage = () => localStorage,
  win: Window | undefined = globalThis.window,
): SnippetStore {
  const read = (): Snippet[] | undefined => {
    try {
      const parsed: unknown = JSON.parse(storage().getItem(SNIPPETS_KEY) || '[]')
      return Array.isArray(parsed) ? parsed.filter(isSnippet) : undefined
    } catch {
      return undefined
    }
  }

  let snippets = read() ?? []
  const added = new Map<string, Snippet>()
  const edits = new Map<string, Edit>()
  const removed = new Set<string>()
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined

  // Applies this store's unsaved changes to what is in storage, which another tab may have changed.
  const pull = () => {
    const saved = read()
    if (!saved) return
    const known = new Set(saved.map((item) => item.id))
    snippets = saved
      .concat(Array.from(added.values()).filter((item) => !known.has(item.id)))
      .filter((item) => !removed.has(item.id))
      .map((item) => Object.assign({}, item, edits.get(item.id)))
  }

  const onHide = (event: Event) => {
    if (event.type === 'pagehide' || win!.document.visibilityState === 'hidden') flush()
  }

  const waiting = (on: boolean) => {
    clearTimeout(timer)
    timer = on ? setTimeout(flush, SAVE_DELAY) : undefined
    const change = on ? 'addEventListener' : 'removeEventListener'
    win?.[change]('pagehide', onHide)
    win?.document[change]('visibilitychange', onHide)
  }

  const write = () => {
    waiting(false)
    try {
      storage().setItem(SNIPPETS_KEY, JSON.stringify(snippets))
    } catch {
      return
    }
    added.clear()
    edits.clear()
    removed.clear()
  }

  function flush() {
    if (!timer) return
    pull()
    write()
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== SNIPPETS_KEY) return
    pull()
    listeners.forEach((listener) => listener())
  }

  const names = (except?: string) =>
    snippets.filter((item) => item.id !== except).map((item) => item.name)
  const find = (id: string) => snippets.find((item) => item.id === id)
  const edit = (snippet: Snippet, change: Edit) => {
    Object.assign(snippet, change)
    edits.set(snippet.id, { ...edits.get(snippet.id), ...change })
  }

  return {
    list: () => snippets.slice(),
    create() {
      pull()
      const snippet = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: uniqueName('Snippet', names()),
        code: '',
      }
      snippets.push(snippet)
      added.set(snippet.id, snippet)
      write()
      return snippet
    },
    rename(id, name) {
      pull()
      const snippet = find(id)
      if (!snippet) return name
      edit(snippet, { name: uniqueName(name, names(id)) })
      write()
      return snippet.name
    },
    save(id, code) {
      const snippet = find(id)
      if (!snippet || snippet.code === code) return
      edit(snippet, { code })
      waiting(true)
    },
    remove(id) {
      pull()
      snippets = snippets.filter((item) => item.id !== id)
      removed.add(id)
      write()
    },
    flush,
    subscribe(listener) {
      if (!listeners.size) win?.addEventListener('storage', onStorage)
      listeners.add(listener)
      return () => {
        if (listeners.delete(listener) && !listeners.size) {
          win?.removeEventListener('storage', onStorage)
        }
      }
    },
  }
}

/**
 * Wraps snippet code in an expression that runs it once to warm up, then `iterations` times in a
 * loop, and evaluates to the loop's duration in milliseconds. The code runs as a function body,
 * so `return` works and top-level `await` does not.
 */
export function benchmarkSource(code: string, iterations: number): string {
  const count = Math.max(1, Math.floor(iterations) || 1)
  return `(()=>{const run=function(){\n${code}\n};run();const start=performance.now();for(let i=0;i<${count};i++)run();return performance.now()-start})()`
}

/**
 * Formats a benchmark as operations per second and mean time per run, such as
 * `12,345 ops/sec, mean 81 µs (1000 runs)`. Durations below the timer resolution count as 1 µs.
 */
export function benchmarkSummary(iterations: number, totalMs: number): string {
  const mean = Math.max(totalMs, 0.001) / iterations
  const time = mean < 1 ? `${+(mean * 1000).toPrecision(3)} µs` : `${+mean.toPrecision(3)} ms`
  return `${Math.round(1000 / mean).toLocaleString('en-US')} ops/sec, mean ${time} (${iterations} runs)`
}

/** First line of the text form of an evaluation result, cut to 200 characters. */
export function summarize(result: RemoteObject): string {
  const line = (
    result.type === 'string'
      ? JSON.stringify(result.value)
      : result.description || String('value' in result ? result.value : result.type)
  ).split('\n')[0]!
  return line.length > 200 ? `${line.slice(0, 200)}…` : line
}
