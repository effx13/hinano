import type { ObjectAccess } from '@hinano/agent'
import { debounce } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { ChevronDownIcon, ChevronLeftIcon, CloseIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarSelect } from '@hinano/ui/toolbar'
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js'
import { contextLines } from './context'
import { listFiles } from './files'
import type { Kind, SearchFile } from './files'
import { createReader } from './reader'
import type { Reader } from './reader'
import { createPattern, parseQuery } from './scan'
import type { Match } from './scan'
import { search } from './search'
import type { FileResult, SearchUpdate } from './search'

const GROUP = 'hinano-search'
const FIRST_ROWS = 20
const MORE_ROWS = 100
const FIRST_FILES = 50
// What the Sources panel shows of a line, and of a file.
const SOURCE_LINE = 4000
const SOURCE_FILE = 1_000_000

const KINDS = [
  { value: 'all', label: 'All files' },
  { value: 'html', label: 'HTML' },
  { value: 'script', label: 'Scripts' },
  { value: 'style', label: 'Styles' },
  { value: 'response', label: 'Responses' },
  { value: 'request', label: 'Requests' },
] as const

const BADGES: Record<Kind, string> = {
  html: 'HTML',
  script: 'JS',
  style: 'CSS',
  response: 'DATA',
  request: 'REQ',
}

type Commands = {
  has(id: string): boolean
  execute(id: string, ...args: unknown[]): Promise<unknown>
}

interface Location {
  result: FileResult
  index: number
}

const plural = (count: number, word: string, suffix = 's') =>
  `${count.toLocaleString('en')} ${word}${count === 1 ? '' : suffix}`

function FileHeader(props: { file: SearchFile }) {
  return (
    <>
      <span class={`search-badge search-badge-${props.file.kind}`}>{BADGES[props.file.kind]}</span>
      <span class="search-file">
        <span class="search-name">{props.file.name}</span>
        <span class="search-path">{props.file.path}</span>
      </span>
    </>
  )
}

function Row(props: { match: Match; onOpen: () => void }) {
  return (
    <button type="button" class="search-row" onClick={() => props.onOpen()}>
      <span class="search-line">
        {props.match.line}
        <Show when={props.match.column > 500}>:{props.match.column + 1}</Show>
      </span>
      <span class="search-text">
        {props.match.before}
        <mark class="search-hit">{props.match.hit}</mark>
        {props.match.after}
      </span>
    </button>
  )
}

function Group(props: { result: FileResult; onOpen: (index: number) => void }) {
  const [open, setOpen] = createSignal(true)
  const [shown, setShown] = createSignal(FIRST_ROWS)
  const matches = () => props.result.matches
  const rest = () => matches().length - shown()

  return (
    <div class="search-group">
      <button
        type="button"
        class="search-header"
        aria-expanded={open()}
        title={props.result.file.url}
        onClick={() => setOpen(!open())}
      >
        <span class="search-caret" />
        <FileHeader file={props.result.file} />
        <span class="search-count">
          {props.result.count.toLocaleString('en')}
          {props.result.more ? '+' : ''}
        </span>
      </button>
      <Show when={open()}>
        <For each={matches().slice(0, shown())}>
          {(match, index) => <Row match={match} onOpen={() => props.onOpen(index())} />}
        </For>
        <Show when={rest() > 0}>
          <button type="button" class="search-more" onClick={() => setShown(shown() + MORE_ROWS)}>
            Show {Math.min(rest(), MORE_ROWS)} more of {rest()}
          </button>
        </Show>
        <Show when={rest() <= 0 && props.result.count > matches().length}>
          <div class="search-note">
            Only the first {matches().length.toLocaleString('en')} matches are listed.
          </div>
        </Show>
      </Show>
    </div>
  )
}

function Viewer(props: {
  location: Location
  onMove: (index: number) => void
  onBack: () => void
}) {
  let body!: HTMLDivElement
  const matches = () => props.location.result.matches
  const file = () => props.location.result.file
  const match = () => matches()[props.location.index]!
  const lines = createMemo(() => contextLines(props.location.result.text, match()))
  const move = (delta: number) =>
    props.onMove((props.location.index + delta + matches().length) % matches().length)

  createEffect(() => {
    lines()
    const hit = body.querySelector<HTMLElement>('.search-hit')
    if (!hit) return
    const scale = body.offsetHeight / (body.getBoundingClientRect().height || 1)
    const top = (hit.getBoundingClientRect().top - body.getBoundingClientRect().top) * scale
    body.scrollTop += top - body.clientHeight / 3
  })

  return (
    <div class="search-viewer">
      <Toolbar>
        <ToolbarButton label="Back to results" onClick={() => props.onBack()}>
          <ChevronLeftIcon />
        </ToolbarButton>
        <span class="search-file" title={file().url}>
          <span class="search-name">{file().name}</span>
        </span>
        <span class="search-count">
          {props.location.index + 1}/{matches().length}
        </span>
        <ToolbarButton
          label="Previous match"
          class="icon-button search-up"
          onClick={() => move(-1)}
        >
          <ChevronDownIcon />
        </ToolbarButton>
        <ToolbarButton label="Next match" onClick={() => move(1)}>
          <ChevronDownIcon />
        </ToolbarButton>
      </Toolbar>
      <div
        class="search-code"
        ref={body}
        tabindex="0"
        role="region"
        aria-label={`${file().name}, line ${match().line}`}
      >
        <For each={lines()}>
          {(line) => (
            <div class="search-code-line" classList={{ 'search-current': !!line.hit }}>
              <span class="search-code-number">{line.number}</span>
              <span class="search-code-text">
                {line.before}
                <Show when={line.hit}>
                  <mark class="search-hit">{line.hit}</mark>
                </Show>
                {line.after}
              </span>
            </div>
          )}
        </For>
      </div>
    </div>
  )
}

export function SearchPanel(props: { context: PluginContext; objects: ObjectAccess }) {
  let root!: HTMLDivElement
  const commands = props.context.commands as unknown as Commands
  const [query, setQuery] = createSignal('')
  const [matchCase, setMatchCase] = createSignal(false)
  const [regex, setRegex] = createSignal(false)
  const [kind, setKind] = createSignal<(typeof KINDS)[number]['value']>('all')
  const [update, setUpdate] = createSignal<SearchUpdate>()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  const [fileLimit, setFileLimit] = createSignal(FIRST_FILES)
  const [location, setLocation] = createSignal<Location>()

  let reader: Reader | undefined
  let current: AbortController | undefined

  const stop = () => {
    current?.abort()
    current = undefined
    reader?.stop()
    setBusy(false)
  }

  const run = async () => {
    current?.abort()
    setError('')
    const { text, accepts } = parseQuery(query())
    if (!text) {
      stop()
      setUpdate()
      return
    }

    let pattern: RegExp
    try {
      pattern = createPattern(text, { matchCase: matchCase(), regex: regex() })
    } catch (reason) {
      stop()
      setUpdate()
      setError((reason as Error).message)
      return
    }

    const own = (current = new AbortController())
    const isCurrent = () => current === own
    reader ??= createReader(root)
    setBusy(true)
    try {
      const files = await listFiles(props.context, reader)
      if (!isCurrent()) return
      setFileLimit(FIRST_FILES)
      const result = await search(
        files.filter(
          (file) =>
            (kind() === 'all' || file.kind === kind()) && accepts(file.url, file.name, file.path),
        ),
        { pattern, regex: regex(), signal: own.signal, onUpdate: setUpdate },
      )
      if (isCurrent()) setUpdate(result)
    } catch (reason) {
      if (isCurrent()) setError((reason as Error).message)
    }
    if (isCurrent()) stop()
  }

  const cancel = () => {
    stop()
    const state = update() ?? { results: [], skipped: [], done: 0, total: 0 }
    setUpdate({ ...state, stopped: 'Search stopped before all files were searched.' })
  }

  const later = debounce(run, 400)
  const now = () => {
    later.cancel()
    void run()
  }
  onCleanup(() => {
    later.cancel()
    stop()
  })

  const reveal = async (result: FileResult, index: number): Promise<boolean> => {
    const { file, text } = result
    const { offset, length, column } = result.matches[index]!

    const element = result.elements?.[index]
    if (element?.isConnected && commands.has('elements.revealObject')) {
      const objectId = props.objects.register(element, GROUP)
      if (!objectId) return false
      try {
        await commands.execute('elements.revealObject', objectId)
      } finally {
        props.objects.release(objectId)
      }
      return true
    }
    if (file.requestId && file.isListed?.() && commands.has('network.reveal')) {
      await commands.execute('network.reveal', file.requestId)
      return true
    }
    if (
      file.sourceId &&
      column + length < SOURCE_LINE &&
      offset < SOURCE_FILE &&
      commands.has('sources.open')
    ) {
      await commands.execute(
        'sources.open',
        file.sourceId,
        text.slice(offset, offset + length),
        offset,
      )
      return true
    }
    return false
  }

  const open = async (result: FileResult, index: number) => {
    if (!(await reveal(result, index).catch(() => false))) setLocation({ result, index })
  }

  const summary = () => {
    const state = update()
    if (busy()) return state ? `Searching ${state.done} of ${state.total} files…` : 'Searching…'
    if (!state || error()) return ''
    const count = state.results.reduce((sum, result) => sum + result.count, 0)
    return `${plural(count, 'match', 'es')} in ${plural(state.results.length, 'file')}`
  }

  const toggle = (set: (value: boolean) => void, value: boolean) => {
    set(!value)
    now()
  }

  return (
    <div class="search" ref={root}>
      <div class="search-results" hidden={!!location()}>
        <Toolbar>
          <input
            class="filter"
            type="search"
            enterkeyhint="search"
            placeholder="Search"
            aria-label="Search all files"
            autocapitalize="off"
            autocomplete="off"
            spellcheck={false}
            aria-invalid={!!error()}
            value={query()}
            onInput={(event) => {
              setQuery(event.currentTarget.value)
              later()
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.isComposing) return
              event.preventDefault()
              reader?.retry()
              now()
            }}
          />
          <ToolbarButton
            label="Match case"
            active={matchCase()}
            class="icon-button search-toggle"
            onClick={() => toggle(setMatchCase, matchCase())}
          >
            Aa
          </ToolbarButton>
          <ToolbarButton
            label="Regular expression"
            active={regex()}
            class="icon-button search-toggle"
            onClick={() => toggle(setRegex, regex())}
          >
            .*
          </ToolbarButton>
        </Toolbar>
        <Toolbar>
          <ToolbarSelect
            label="Files to search"
            value={kind()}
            options={KINDS}
            onChange={(value) => {
              setKind(value)
              now()
            }}
          />
          <span class="search-status" role="status">
            {summary()}
          </span>
          <Show when={busy()}>
            <ToolbarButton label="Stop search" onClick={cancel}>
              <CloseIcon />
            </ToolbarButton>
          </Show>
        </Toolbar>
        <Show when={error() || update()?.stopped}>
          <div class="search-error" role="alert">
            {error() || update()?.stopped}
          </div>
        </Show>
        <div class="search-list">
          <For each={update()?.results.slice(0, fileLimit())}>
            {(result) => <Group result={result} onOpen={(index) => open(result, index)} />}
          </For>
          <Show when={(update()?.results.length ?? 0) > fileLimit()}>
            <button
              type="button"
              class="search-more"
              onClick={() => setFileLimit(fileLimit() + FIRST_FILES)}
            >
              Show more files ({update()!.results.length - fileLimit()} left)
            </button>
          </Show>
          <Show when={!update() && !busy() && !error()}>
            <EmptyState
              title="Nothing searched yet"
              description="Searches the page's HTML, scripts, stylesheets, requests and recorded responses. Add file:name to search only some files, or -file:name to leave some out."
            />
          </Show>
          <Show
            when={
              update() && !busy() && !error() && !update()!.stopped && !update()!.results.length
            }
          >
            <EmptyState
              title="No matches"
              description={`Searched ${plural(update()!.done - update()!.skipped.length, 'file')}.`}
            />
          </Show>
          <Show when={update()?.skipped.length}>
            <details class="search-skipped">
              <summary>{plural(update()!.skipped.length, 'file')} not searched</summary>
              <For each={update()!.skipped}>
                {({ file, reason }) => (
                  <div class="search-skip" title={file.url}>
                    <FileHeader file={file} />
                    <span class="search-reason">{reason}</span>
                  </div>
                )}
              </For>
            </details>
          </Show>
        </div>
      </div>
      <Show when={location()}>
        {(shown) => (
          <Viewer
            location={shown()}
            onMove={(index) => setLocation({ ...shown(), index })}
            onBack={() => setLocation()}
          />
        )}
      </Show>
    </div>
  )
}
