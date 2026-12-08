import type { Session } from '@hinano/protocol'
import { ChevronLeftIcon, EditIcon, PlayIcon, PlusIcon, TrashIcon } from '@hinano/ui/icons'
import { ToolbarSelect } from '@hinano/ui/toolbar'
import { createEffect, createSignal, For, on, onCleanup, Show } from 'solid-js'
import { BENCHMARK_RUNS, benchmarkSource, benchmarkSummary, summarize } from './snippets'
import type { Snippet } from './snippets'

const RUNS = BENCHMARK_RUNS.map((count) => ({
  value: String(count),
  label: `${count.toLocaleString('en-US')} runs`,
}))

export function SnippetTree(props: {
  snippets: Snippet[]
  selected?: string
  onSelect: (id: string) => void
  onCreate: () => void
}) {
  const [open, setOpen] = createSignal(true)
  return (
    <div role="none">
      <button
        type="button"
        role="treeitem"
        aria-level={1}
        class="src-origin"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <span class="src-caret" />
        <span class="src-snip-title">Snippets</span>
        <span class="src-origin-count">{props.snippets.length}</span>
      </button>
      <Show when={open()}>
        <div role="group">
          <button
            type="button"
            role="treeitem"
            aria-level={2}
            class="src-item src-snip-new"
            onClick={() => props.onCreate()}
          >
            <PlusIcon />
            New snippet
          </button>
          <For each={props.snippets}>
            {(snippet) => (
              <button
                type="button"
                role="treeitem"
                aria-level={2}
                class="src-item"
                aria-selected={props.selected === snippet.id}
                onClick={() => props.onSelect(snippet.id)}
              >
                <span class="src-badge src-badge-js">JS</span>
                <span class="src-item-name">{snippet.name}</span>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  )
}

export function SnippetEditor(props: {
  session: Session
  snippet: Snippet
  onSave: (code: string) => void
  onRename: (name: string) => void
  onDelete: () => void
  onFlush?: () => void
  onBack?: () => void
}) {
  let area!: HTMLTextAreaElement
  let renameButton!: HTMLButtonElement
  let deleteButton!: HTMLButtonElement
  const initial = props.snippet.code
  const [runs, setRuns] = createSignal('1000')
  const [status, setStatus] = createSignal('')
  const [failed, setFailed] = createSignal(false)
  const [renaming, setRenaming] = createSignal(false)
  const [confirming, setConfirming] = createSignal(false)

  createEffect(
    on(
      () => props.snippet.code,
      (code) => {
        if (area.value !== code) area.value = code
      },
      { defer: true },
    ),
  )
  onCleanup(() => props.onFlush?.())

  const finishRename = (name?: string) => {
    if (!renaming()) return
    setRenaming(false)
    if (name?.trim() && name.trim() !== props.snippet.name) props.onRename(name)
  }

  const onRenameKey = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    finishRename(event.key === 'Enter' ? event.currentTarget.value : undefined)
    renameButton.focus()
  }

  const closeConfirm = () => {
    setConfirming(false)
    deleteButton.focus()
  }

  const onConfirmKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    closeConfirm()
  }

  const run = async (bench?: number) => {
    const { session } = props
    setStatus('Running…')
    setFailed(false)
    try {
      const { result, exceptionDetails } = await session.send(
        'Runtime.evaluate',
        bench
          ? { expression: benchmarkSource(area.value, bench), returnByValue: true }
          : { expression: area.value, replMode: true, generatePreview: true, awaitPromise: true },
      )
      if (!bench || exceptionDetails)
        session
          .send('Runtime.callFunctionOn', {
            functionDeclaration: `function(v){console.${exceptionDetails ? 'error' : 'log'}(v)}`,
            arguments: [result],
          })
          .catch(() => {})
      setFailed(!!exceptionDetails)
      setStatus(
        exceptionDetails
          ? `${exceptionDetails.text} ${summarize(result)}`
          : bench
            ? benchmarkSummary(bench, Number(result.value))
            : summarize(result),
      )
    } catch (reason) {
      setFailed(true)
      setStatus(String((reason as Error).message ?? reason))
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void run()
    } else if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      area.ownerDocument.execCommand('insertText', false, '  ')
    }
  }

  return (
    <div class="src-file src-snip">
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
        <Show
          when={renaming()}
          fallback={
            <>
              <h2 class="src-file-name">{props.snippet.name}</h2>
              <span class="toolbar-spacer" />
            </>
          }
        >
          <input
            ref={(input) => queueMicrotask(() => (input.focus(), input.select()))}
            class="filter src-snip-rename"
            aria-label="Snippet name"
            value={props.snippet.name}
            maxLength={100}
            autocapitalize="off"
            autocomplete="off"
            autocorrect="off"
            spellcheck={false}
            enterkeyhint="done"
            onKeyDown={onRenameKey}
            onBlur={(event) => finishRename(event.currentTarget.value)}
          />
        </Show>
        <button
          ref={renameButton}
          type="button"
          class="icon-button"
          aria-label="Rename snippet"
          title="Rename snippet"
          disabled={renaming()}
          onClick={() => setRenaming(true)}
        >
          <EditIcon />
        </button>
        <button
          ref={deleteButton}
          type="button"
          class="icon-button"
          aria-label="Delete snippet"
          title="Delete snippet"
          aria-expanded={confirming()}
          onClick={() => setConfirming(!confirming())}
        >
          <TrashIcon />
        </button>
        <button
          type="button"
          class="icon-button"
          aria-label="Run"
          title="Run (Ctrl+Enter)"
          onClick={() => void run()}
        >
          <PlayIcon />
        </button>
      </div>
      <Show when={confirming()}>
        <div
          class="toolbar src-snip-confirm"
          role="group"
          aria-labelledby="src-snip-confirm-text"
          onKeyDown={onConfirmKey}
        >
          <span id="src-snip-confirm-text" class="src-snip-question">
            Delete {props.snippet.name}?
          </span>
          <button
            ref={(button) => queueMicrotask(() => button.focus())}
            type="button"
            class="button"
            onClick={closeConfirm}
          >
            Cancel
          </button>
          <button type="button" class="button" onClick={() => props.onDelete()}>
            Delete
          </button>
        </div>
      </Show>
      <div class="toolbar">
        <ToolbarSelect label="Benchmark runs" value={runs()} options={RUNS} onChange={setRuns} />
        <button type="button" class="button" onClick={() => void run(Number(runs()))}>
          Benchmark
        </button>
      </div>
      <p class="src-snip-status" classList={{ 'v-error': failed() }} role="status">
        {status()}
      </p>
      <textarea
        ref={area}
        class="src-snip-code"
        aria-label="Snippet code"
        placeholder="Code to run in the page"
        value={initial}
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        spellcheck={false}
        wrap="off"
        onInput={() => props.onSave(area.value)}
        onBlur={() => props.onFlush?.()}
        onKeyDown={onKeyDown}
      />
    </div>
  )
}
