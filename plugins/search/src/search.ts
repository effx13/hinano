import type { SearchFile } from './files'
import { isRisky, LIMITS, newScan, scan } from './scan'
import type { Match, ScanLimits, ScanState } from './scan'

const SLICE = 12
const READERS = 4
const TOTAL = 20_000
const WORKER_TIMEOUT = 4000
const STALL = 1000

export interface FileResult {
  file: SearchFile
  text: string
  matches: Match[]
  count: number
  /** The file has more matches than were counted. */
  more: boolean
  /** For the live document, the element around each match. */
  elements?: Array<Element | undefined>
}

export interface Skipped {
  file: SearchFile
  reason: string
}

export interface SearchUpdate {
  results: FileResult[]
  skipped: Skipped[]
  done: number
  total: number
  /** Why the search ended before all files were searched. */
  stopped?: string
}

export interface SearchOptions {
  pattern: RegExp
  /** The pattern is a regular expression the user wrote, so it may be slow. */
  regex: boolean
  signal: AbortSignal
  onUpdate(update: SearchUpdate): void
  createWorker?: (source: string) => Worker
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve))

class SlowPattern extends Error {}

/** Why a pattern was refused or given up on. */
export const SLOW = 'The pattern is too slow, so the search was stopped.'
export const RISKY =
  'This pattern can freeze the page: it repeats a group that also repeats, and the page does not allow workers.'

function blobWorker(source: string): Worker {
  const trusted = (globalThis as { __HINANO_TRUSTED__?: { createScriptURL(url: string): string } })
    .__HINANO_TRUSTED__
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  try {
    return new Worker(trusted?.createScriptURL(url) ?? url)
  } finally {
    setTimeout(URL.revokeObjectURL, 10_000, url)
  }
}

type Scanner = (text: string) => Promise<ScanState>

/** Searches on the main thread in short slices. */
export function mainScanner(pattern: RegExp, signal: AbortSignal, limits: ScanLimits): Scanner {
  return async (text) => {
    const state = newScan()
    for (;;) {
      if (signal.aborted) return state
      const started = Date.now()
      const complete = scan(text, pattern, state, limits, started + SLICE)
      if (Date.now() - started > STALL && limits.segment !== Infinity) throw new SlowPattern()
      if (complete) return state
      await pause()
    }
  }
}

// Remembered for the page, so a page that blocks workers reports one CSP violation at most.
let workersBlocked = false

/** Searches in a worker, which can be stopped in the middle of a slow pattern. */
function workerScanner(options: SearchOptions): { scan: Scanner; stop(): void } {
  const { pattern, signal } = options
  let worker: Worker | undefined
  let stop: () => void = () => {}

  const fallback: Scanner = (text) => {
    if (isRisky(pattern.source)) return Promise.reject(new SlowPattern(RISKY))
    return mainScanner(pattern, signal, { ...LIMITS, segment: 10_000 })(text)
  }

  return {
    stop: () => {
      stop()
      worker?.terminate()
      worker = undefined
    },
    scan: (text) => {
      if (workersBlocked) return fallback(text)
      try {
        worker ??= (options.createWorker ?? blobWorker)(
          `const f=${scan};onmessage=({data:[t,p,s,l]})=>{f(t,p,s,l,Infinity);postMessage(s)}`,
        )
      } catch {
        workersBlocked = true
        return fallback(text)
      }
      const current = worker
      return new Promise<ScanState>((resolve, reject) => {
        const timer = setTimeout(() => {
          current.terminate()
          worker = undefined
          reject(new SlowPattern())
        }, WORKER_TIMEOUT)
        stop = () => {
          clearTimeout(timer)
          resolve(newScan())
        }
        current.onmessage = (event) => {
          clearTimeout(timer)
          resolve(event.data as ScanState)
        }
        current.onerror = (event) => {
          event.preventDefault?.()
          clearTimeout(timer)
          workersBlocked = true
          worker = undefined
          fallback(text).then(resolve, reject)
        }
        current.postMessage([text, pattern, newScan(), LIMITS])
      })
    },
  }
}

/** Searches files a few at a time, reporting after each one, until done or aborted. */
export async function search(
  files: readonly SearchFile[],
  options: SearchOptions,
): Promise<SearchUpdate> {
  const { pattern, signal } = options
  const found: Array<FileResult | undefined> = []
  const skipped: Skipped[] = []
  let done = 0
  let total = 0
  let stopped: string | undefined
  let next = 0

  const worker = options.regex ? workerScanner(options) : undefined
  const scanText = worker?.scan ?? mainScanner(pattern, signal, LIMITS)
  if (worker) signal.addEventListener('abort', worker.stop)

  const update = (): SearchUpdate => ({
    results: found.filter((item): item is FileResult => !!item),
    skipped: [...skipped],
    done,
    total: files.length,
    stopped,
  })

  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = (text: string) => {
    const result = queue.then(() => (stopped || signal.aborted ? newScan() : scanText(text)))
    queue = result.catch(() => undefined)
    return result
  }

  const process = async (index: number) => {
    const file = files[index]!
    let text: string
    try {
      text = await file.read()
    } catch (error) {
      if (!signal.aborted) skipped.push({ file, reason: (error as Error).message })
      return
    }
    let state: ScanState
    try {
      state = await inTurn(text)
    } catch (error) {
      if (!(error instanceof SlowPattern)) throw error
      stopped ??= error.message || SLOW
      return
    }
    if (!state.count) return
    total += state.count
    if (total >= TOTAL) stopped ??= `Stopped at ${TOTAL.toLocaleString('en')} matches.`
    found[index] = {
      file,
      text,
      matches: state.matches,
      count: state.count,
      more: state.count >= LIMITS.counted,
      elements: file.elementAt && state.matches.map(({ offset }) => file.elementAt!(offset)),
    }
  }

  await Promise.all(
    Array.from({ length: READERS }, async () => {
      while (next < files.length && !stopped && !signal.aborted) {
        await process(next++)
        done++
        if (!signal.aborted) options.onUpdate(update())
      }
    }),
  )

  if (worker) {
    signal.removeEventListener('abort', worker.stop)
    worker.stop()
  }
  return update()
}
