import type { Session } from '@noah/protocol'
import { createSignal, For, onCleanup, Show } from 'solid-js'
import { PlayIcon } from '../../components/icons'
import { createCompleter, parseCompletionQuery } from './completion'
import type { CompletionQuery } from './completion'

const MAX_SUGGESTIONS = 50
const HISTORY_KEY = 'noah:history'
const HISTORY_LIMIT = 100

function readHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
  } catch {
    return []
  }
}

function writeHistory(history: string[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_LIMIT)))
  } catch {}
}

export function Prompt(props: { session: Session; onRun(code: string): Promise<void> }) {
  const completer = createCompleter(props.session)
  const [suggestions, setSuggestions] = createSignal<string[]>([])
  const [selected, setSelected] = createSignal(0)
  const history = readHistory()
  let historyIndex = history.length
  let draft = ''
  let input!: HTMLTextAreaElement
  let list: HTMLUListElement | undefined
  let query: CompletionQuery | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0

  onCleanup(() => clearTimeout(timer))

  const autosize = () => {
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }

  const closeSuggestions = () => {
    request++
    setSuggestions([])
  }

  const suggest = () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const caret = input.selectionStart ?? input.value.length
      const current = parseCompletionQuery(input.value.slice(0, caret))
      if (!current || (!current.base && !current.prefix)) return closeSuggestions()
      const id = ++request
      const items = await completer.complete(current)
      if (id !== request) return
      query = current
      setSelected(0)
      setSuggestions(items.slice(0, MAX_SUGGESTIONS))
    }, 80)
  }

  const setValue = (value: string, caret = value.length) => {
    input.value = value
    input.setSelectionRange(caret, caret)
    autosize()
  }

  const accept = (name: string) => {
    if (!query) return
    const caret = input.selectionStart ?? input.value.length
    const before = input.value.slice(0, caret - query.prefix.length) + name
    setValue(before + input.value.slice(caret), before.length)
    closeSuggestions()
    input.focus()
  }

  const run = async () => {
    const code = input.value
    if (!code.trim()) return
    if (history[history.length - 1] !== code) history.push(code)
    writeHistory(history)
    historyIndex = history.length
    draft = ''
    setValue('')
    closeSuggestions()
    await props.onRun(code)
    completer.reset()
  }

  const navigateHistory = (direction: -1 | 1) => {
    const next = historyIndex + direction
    if (next < 0 || next > history.length) return false
    if (historyIndex === history.length) draft = input.value
    historyIndex = next
    setValue(next === history.length ? draft : (history[next] ?? ''))
    return true
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const items = suggestions()
    if (items.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        const next = (selected() + step + items.length) % items.length
        setSelected(next)
        list?.children[next]?.scrollIntoView?.({ block: 'nearest' })
        return
      }
      if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
        event.preventDefault()
        accept(items[selected()] ?? '')
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        closeSuggestions()
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      void run()
      return
    }
    const caret = input.selectionStart ?? 0
    if (event.key === 'ArrowUp' && !input.value.slice(0, caret).includes('\n')) {
      if (navigateHistory(-1)) event.preventDefault()
    } else if (event.key === 'ArrowDown' && !input.value.slice(caret).includes('\n')) {
      if (navigateHistory(1)) event.preventDefault()
    }
  }

  return (
    <div class="prompt">
      <Show when={suggestions().length}>
        <ul class="suggestions" role="listbox" ref={list}>
          <For each={suggestions()}>
            {(name, index) => (
              <li
                role="option"
                aria-selected={index() === selected()}
                onPointerDown={(event) => {
                  event.preventDefault()
                  accept(name)
                }}
              >
                {name}
              </li>
            )}
          </For>
        </ul>
      </Show>
      <span class="prompt-caret" aria-hidden="true">
        ›
      </span>
      <textarea
        ref={input}
        rows={1}
        aria-label="Console prompt"
        autocapitalize="off"
        autocomplete="off"
        spellcheck={false}
        enterkeyhint="send"
        onInput={() => {
          autosize()
          suggest()
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(closeSuggestions, 100)}
      />
      <button type="button" class="icon-button run" aria-label="Run" onClick={() => void run()}>
        <PlayIcon />
      </button>
    </div>
  )
}
