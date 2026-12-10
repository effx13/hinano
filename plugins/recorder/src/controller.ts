import type { PluginContext } from '@hinano/plugin-kit'
import { batch, createSignal } from 'solid-js'
import type { Accessor } from 'solid-js'
import { showIndicator } from './indicator'
import type { Indicator } from './indicator'
import { hideSecrets, recordEvents, viewportStep } from './record'
import { replay, Stopped } from './replay'
import { appendNavigation, canNavigate, parseRecording } from './steps'
import { createSession, loadRecordings, saveRecordings } from './storage'
import type { Recording, Step } from './types'

/** How far a replay got. */
export interface Progress {
  id: string
  /** Index of the current step. */
  index: number
  state: 'running' | 'done' | 'failed' | 'stopped'
  error?: string
  /** Steps that were left out. */
  skipped: readonly number[]
}

/** A replay that waits for the values of masked steps. */
export interface Question {
  id: string
  /** Index of the first step to run. */
  from: number
  delay: number
  skipped: readonly number[]
}

/** State and actions of the Recorder, shared by `setup` and the panel. */
export interface Recorder {
  recordings: Accessor<readonly Recording[]>
  /** The steps recorded so far while recording, `undefined` otherwise. */
  live: Accessor<readonly Step[] | undefined>
  progress: Accessor<Progress | undefined>
  asking: Accessor<Question | undefined>
  /** Id of the recording open in the panel. */
  selected: Accessor<string | undefined>
  /** Why recordings could not be saved. */
  error: Accessor<string>
  /** Whether recording and replay continue after the page loads again. */
  survivesLoad(): boolean
  select(id: string | undefined): void
  record(): void
  /** Ends the recording and saves it. */
  finish(): void
  /** Replays a recording from step `from`, or sets `asking` first when it needs secrets. */
  play(id: string, delay: number, from?: number): void
  /** Starts the replay `asking` is about, or drops it without values. */
  answer(secrets?: Record<number, string>): void
  stop(): void
  rename(id: string, title: string): void
  remove(id: string): void
  setSteps(id: string, steps: Step[]): void
  /** Adds an exported recording. Throws an `Error` when the text is not one. */
  importText(text: string): void
  dispose(): void
}

const FRESH_MS = 15_000

const pad = (value: number) => String(value).padStart(2, '0')

function timestamp(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

const wasReloaded = (): boolean => {
  const [entry] = performance.getEntriesByType?.('navigation') ?? []
  return (entry as PerformanceNavigationTiming | undefined)?.type === 'reload'
}

/**
 * Loads the saved recordings, and continues a recording or replay that a page load cut short.
 *
 * @param win - Page window.
 * @param context - The plugin's context.
 * @returns The recorder.
 */
export function createRecorder(win: Window & typeof globalThis, context: PluginContext): Recorder {
  const { storage, ui } = context
  const doc = win.document
  const loadedEarly = doc.readyState !== 'complete'
  const session = createSession()
  const [recordings, setRecordings] = createSignal<readonly Recording[]>(loadRecordings(storage))
  const [live, setLive] = createSignal<readonly Step[]>()
  const [progress, setProgress] = createSignal<Progress>()
  const [asking, setAsking] = createSignal<Question>()
  const [selected, select] = createSignal<string>()
  const [error, setError] = createSignal('')
  let secretNames = new Set<string>()
  let stopEvents: (() => void) | undefined
  let indicator: Indicator | undefined
  let replaying: { abort: AbortController; next: number; delay: number } | undefined

  const survivesLoad = () =>
    loadedEarly ||
    context.plugins.autoload().includes(context.id) ||
    context.plugins.list().some((item) => item.id === context.id && item.preset) ||
    Array.from(doc.querySelectorAll<HTMLElement>('script[data-plugins]')).some((script) =>
      script.dataset.plugins!.split(',').some((id) => id.trim() === context.id),
    )

  const hideIndicator = () => {
    indicator?.remove()
    indicator = undefined
  }

  const show = (text: string, onStop: () => void) => {
    hideIndicator()
    indicator = showIndicator(doc, text, onStop, ui.nonce)
  }

  const save = (change: (list: Recording[]) => Recording[]) => {
    const stored = loadRecordings(storage)
    const known = new Set(stored.map((item) => item.id))
    // Keeps recordings that could not be saved, and takes in those of other tabs.
    const list = change([...recordings().filter((item) => !known.has(item.id)), ...stored])
    batch(() => {
      setRecordings(list)
      setError(saveRecordings(storage, list) ?? '')
    })
  }

  const change = (id: string, patch: Partial<Recording>) =>
    save((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)))

  const add = (title: string, steps: Step[]) => {
    const recording = { id: newId(), title, created: Date.now(), steps }
    save((list) => [recording, ...list])
    select(recording.id)
  }

  const listen = (steps: Step[]) => {
    setLive(steps)
    const label = () => `Recording · ${live()?.length ?? 0}`
    show(label(), finish)
    stopEvents = recordEvents(win, {
      secretNames,
      steps: () => [...(live() ?? [])],
      set: (next) => {
        setLive(next)
        indicator?.update(label())
      },
    })
  }

  const leaveRecording = (): Step[] | undefined => {
    if (!stopEvents) return undefined
    stopEvents()
    stopEvents = undefined
    const steps = live()
    setLive(undefined)
    hideIndicator()
    return steps && [...steps]
  }

  const record = () => {
    stop()
    setAsking(undefined)
    if (stopEvents) return
    secretNames = new Set()
    const url = hideSecrets(win.location.href)
    listen([
      viewportStep(win),
      { type: 'navigate', url, assertedEvents: [{ type: 'navigation', url, title: doc.title }] },
    ])
    ui.hide()
  }

  const finish = () => {
    const steps = leaveRecording()
    if (!steps) return
    add(`Recording ${timestamp()}`, steps)
    ui.show(context.id)
  }

  const begin = (id: string, delay: number, from: number, skipped: readonly number[]) => {
    const rest =
      recordings()
        .find((item) => item.id === id)
        ?.steps.slice(from) ?? []
    const masked = rest.findIndex((step) => step.masked)
    const load = survivesLoad() ? rest.findIndex((step) => step.type === 'navigate') : -1
    // Values are kept in memory only, so asking before a page load would lose them.
    if (masked < 0 || (load >= 0 && load < masked)) {
      void run({ id, delay, from, skipped })
      return
    }
    stop()
    select(id)
    setProgress(undefined)
    setAsking({ id, delay, from, skipped })
    ui.show(context.id)
  }

  const run = async ({ id, delay, from, skipped }: Question, secrets?: Record<number, string>) => {
    stop()
    setAsking(undefined)
    const recording = recordings().find((item) => item.id === id)
    if (!recording || stopEvents) return
    const total = recording.steps.length
    const own = { abort: new AbortController(), next: from, delay }
    replaying = own
    select(id)
    const update = (patch: Partial<Progress>) => {
      if (replaying === own) setProgress((value) => value && { ...value, ...patch })
    }
    setProgress({ id, index: from, state: 'running', skipped })
    show('Replaying', stop)
    try {
      await replay(win, recording.steps, {
        from,
        delay,
        secrets,
        signal: own.abort.signal,
        survivesLoad: survivesLoad(),
        onStep: (index) => {
          own.next = index
          update({ index })
          indicator?.update(`Replaying · ${index + 1}/${total}`)
        },
        onDone: (index) => {
          own.next = index + 1
        },
        onSkip: (index) => update({ skipped: [...(progress()?.skipped ?? []), index] }),
      })
      update({ state: 'done', index: total })
    } catch (reason) {
      update(
        reason instanceof Stopped
          ? { state: 'stopped' }
          : { state: 'failed', error: (reason as Error).message },
      )
    }
    if (replaying !== own) return
    replaying = undefined
    hideIndicator()
  }

  const stop = () => {
    if (!replaying) return
    replaying.abort.abort()
    replaying = undefined
    setProgress((value) => value && { ...value, state: 'stopped' })
    hideIndicator()
  }

  const reset = (id: string) => {
    if (asking()?.id === id) setAsking(undefined)
    if (progress()?.id !== id) return
    stop()
    setProgress(undefined)
  }

  const onPageHide = () => {
    const at = Date.now()
    if (stopEvents) {
      const steps = leaveRecording()
      if (steps) session?.save({ kind: 'record', at, steps, secretNames: [...secretNames] })
      return
    }
    const current = progress()
    if (!replaying || !current) return
    const { next, delay } = replaying
    const skipped = [...current.skipped]
    session?.save({ kind: 'replay', at, id: current.id, next, delay, skipped })
    stop()
    setProgress(undefined)
  }

  const resume = () => {
    const saved = session?.take()
    if (saved?.kind === 'record') {
      const last = saved.steps[saved.steps.length - 1]
      const cause = canNavigate(saved.steps) || last?.type === 'change'
      const caused = cause && !wasReloaded() && Date.now() - saved.at < FRESH_MS
      secretNames = new Set(saved.secretNames)
      const url = hideSecrets(win.location.href, secretNames)
      listen(appendNavigation(saved.steps, url, doc.title, caused))
    } else if (saved?.kind === 'replay') {
      const start = () => begin(saved.id, saved.delay, saved.next, saved.skipped)
      if (doc.readyState === 'complete') start()
      else win.addEventListener('load', start, { once: true })
      cleanupLoad = () => win.removeEventListener('load', start)
    }
  }

  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) resume()
  }

  let cleanupLoad: (() => void) | undefined
  win.addEventListener('pagehide', onPageHide)
  win.addEventListener('pageshow', onPageShow)
  resume()

  return {
    recordings,
    live,
    progress,
    asking,
    selected,
    error,
    survivesLoad,
    select,
    record,
    finish,
    play: (id, delay, from = 0) => begin(id, delay, from, []),
    answer(secrets) {
      const question = asking()
      setAsking(undefined)
      if (question && secrets) void run(question, secrets)
    },
    stop,
    rename: (id, title) => change(id, { title }),
    remove(id) {
      reset(id)
      if (selected() === id) select(undefined)
      save((list) => list.filter((item) => item.id !== id))
    },
    setSteps(id, steps) {
      reset(id)
      change(id, { steps })
    },
    importText(text) {
      const { title, steps } = parseRecording(text)
      add(title, steps)
    },
    dispose() {
      win.removeEventListener('pagehide', onPageHide)
      win.removeEventListener('pageshow', onPageShow)
      cleanupLoad?.()
      stop()
      const steps = leaveRecording()
      if (steps) add(`Recording ${timestamp()}`, steps)
    },
  }
}
