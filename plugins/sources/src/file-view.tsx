import { copyText, debounce, formatBytes, isSafeUrl } from '@hinano/plugin-kit'
import type { FrameResource, Session } from '@hinano/protocol'
import { CodeViewer, codeLanguage } from '@hinano/ui/code-highlight'
import type { CodeLanguage } from '@hinano/ui/code-highlight'
import { ChevronDownIcon, ChevronLeftIcon, CopyIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ToolbarButton } from '@hinano/ui/toolbar'
import { createEffect, createMemo, createSignal, on, onCleanup, Show } from 'solid-js'
import type { Signal } from 'solid-js'
import { prettyPrint } from './pretty'
import { resourceLabel } from './tree'

const MAX_MATCHES = 10_000

const TYPE_LANGUAGE: Partial<Record<FrameResource['type'], CodeLanguage>> = {
  Script: 'js',
  Stylesheet: 'css',
  Document: 'html',
}

/** An occurrence of `text` to open, in the file with this id. */
export interface SourceLocation {
  id: string
  text: string
  offset: number
}

/** Start offsets of case-insensitive hits of `query` in `text`, or of line n for a `:n` query. */
export function findAll(text: string, query: string, limit = MAX_MATCHES): number[] {
  if (!query) return []
  const line = /^:(\d+)$/.exec(query)
  if (line) {
    const before = +line[1]! - 1
    return before
      ? findAll(text, '\n', before)
          .slice(-1)
          .map((end) => end + 1)
      : [0]
  }
  const haystack = text.toLowerCase()
  const needle = query.toLowerCase()
  const hits: number[] = []
  for (let index = haystack.indexOf(needle); index >= 0 && hits.length < limit;) {
    hits.push(index)
    index = haystack.indexOf(needle, index + needle.length)
  }
  return hits
}

export function FileView(props: {
  session: Session
  resource: FrameResource
  location: Signal<SourceLocation | undefined>
  onBack?: () => void
}) {
  const [content, setContent] = createSignal<string>()
  const [truncated, setTruncated] = createSignal(false)
  const [error, setError] = createSignal('')
  const [pretty, setPretty] = createSignal(false)
  const [input, setInput] = createSignal('')
  const [query, setQuery] = createSignal('')
  const [current, setCurrent] = createSignal(0)
  const [status, setStatus] = createSignal('')

  const language = createMemo((): CodeLanguage => {
    const named = codeLanguage(
      props.resource.inline ? '' : props.resource.url,
      props.resource.mimeType,
    )
    return named === 'text' ? (TYPE_LANGUAGE[props.resource.type] ?? 'text') : named
  })

  const isImage = () => props.resource.type === 'Image' && isSafeUrl(props.resource.url)
  const canPretty = () => /js|css/.test(language())

  createEffect(
    on(
      () => props.resource.id,
      async (id) => {
        setContent(undefined)
        setError('')
        setPretty(false)
        setCurrent(0)
        if (isImage()) return
        if (props.resource.type === 'Font' || props.resource.type === 'Media') {
          setError('This is a binary file, so there is no text to show.')
          return
        }
        try {
          const result = await props.session.send('Page.getResourceContent', { id })
          if (id !== props.resource.id) return
          setContent(result.content)
          setTruncated(!!result.truncated)
          if (
            canPretty() &&
            result.content.length > 2000 &&
            result.content.split('\n', 6).length < 5
          )
            setPretty(true)
        } catch (reason) {
          if (id === props.resource.id) setError(String((reason as Error).message ?? reason))
        }
      },
    ),
  )

  const shown = createMemo(() => {
    const text = content() ?? ''
    return pretty() ? prettyPrint(text, language()) : text
  })

  const matches = createMemo(() => findAll(shown(), query()))
  const search = debounce((value: string) => {
    setQuery(value)
    setCurrent(0)
  }, 150)
  onCleanup(() => search.cancel())

  createEffect(() => {
    const text = content()
    const target = props.location[0]()
    if (text === undefined || target?.id !== props.resource.id) return
    props.location[1]()
    setInput(target.text)
    setQuery(target.text)
    setCurrent(findAll(text.slice(0, target.offset), target.text).length)
  })

  const step = (delta: number) => {
    const count = matches().length
    if (count) setCurrent((current() + delta + count) % count)
  }

  const copy = async () => {
    setStatus((await copyText(shown())) ? 'Copied' : 'Copy failed')
    setTimeout(() => setStatus(''), 1500)
  }

  return (
    <div class="src-file">
      <div class="toolbar src-file-bar">
        <Show when={props.onBack}>
          <button
            type="button"
            class="icon-button"
            aria-label="Back to files"
            onClick={() => props.onBack?.()}
          >
            <ChevronLeftIcon />
          </button>
        </Show>
        <span class="src-file-name" title={props.resource.url}>
          {resourceLabel(props.resource)}
        </span>
        <span class="toolbar-spacer" />
        <span class="src-status" role="status">
          {status()}
        </span>
        <Show when={canPretty() && content() !== undefined}>
          <button
            type="button"
            class="icon-button src-pretty"
            aria-label="Pretty print"
            aria-pressed={pretty()}
            classList={{ active: pretty() }}
            onClick={() => {
              setPretty(!pretty())
              setCurrent(0)
            }}
          >
            {'{ }'}
          </button>
        </Show>
        <ToolbarButton label="Copy file" onClick={copy}>
          <CopyIcon />
        </ToolbarButton>
      </div>
      <Show when={!isImage()}>
        <div class="toolbar src-search">
          <input
            class="filter"
            type="search"
            placeholder="Find or :line"
            aria-label="Find in file"
            autocapitalize="off"
            autocomplete="off"
            spellcheck={false}
            value={input()}
            onInput={(event) => {
              setInput(event.currentTarget.value)
              search(event.currentTarget.value)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              search.flush()
              step(event.shiftKey ? -1 : 1)
            }}
          />
          <span class="src-count">
            {query()
              ? `${matches().length ? current() + 1 : 0}/${matches().length}${matches().length >= MAX_MATCHES ? '+' : ''}`
              : ''}
          </span>
          <button
            type="button"
            class="icon-button src-prev"
            aria-label="Previous match"
            onClick={() => step(-1)}
          >
            <ChevronDownIcon />
          </button>
          <button type="button" class="icon-button" aria-label="Next match" onClick={() => step(1)}>
            <ChevronDownIcon />
          </button>
        </div>
      </Show>
      <Show when={truncated()}>
        <div class="src-notice">
          Showing the first {formatBytes(shown().length)}; the file is larger.
        </div>
      </Show>
      <div class="src-code">
        <Show
          when={!isImage()}
          fallback={
            <div class="src-image">
              <img src={props.resource.url} alt={resourceLabel(props.resource)} />
            </div>
          }
        >
          <Show
            when={content() !== undefined}
            fallback={
              <Show when={error()} fallback={<EmptyState title="Loading…" />}>
                <EmptyState title="Can't show this file" description={error()} />
              </Show>
            }
          >
            <CodeViewer
              code={shown()}
              language={language()}
              matches={matches()}
              matchLength={query().length}
              current={current()}
            />
          </Show>
        </Show>
      </div>
    </div>
  )
}
