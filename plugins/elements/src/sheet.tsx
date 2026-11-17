import { createSignal, For, onMount, Show } from 'solid-js'

export interface SheetAction {
  label: string
  danger?: boolean
  run(): void | Promise<void>
}

export function ActionSheet(props: { title: string; actions: SheetAction[]; onClose(): void }) {
  // A tap that opened the sheet must not also close it through the backdrop.
  const opened = Date.now()

  return (
    <div
      class="el-backdrop"
      onClick={(event) =>
        event.target === event.currentTarget && Date.now() - opened > 400 && props.onClose()
      }
    >
      <div class="el-sheet" role="menu" aria-label={props.title}>
        <div class="el-sheet-title">{props.title}</div>
        <For each={props.actions}>
          {(action) => (
            <button
              type="button"
              role="menuitem"
              class="el-sheet-item"
              classList={{ danger: !!action.danger }}
              onClick={() => {
                props.onClose()
                void action.run()
              }}
            >
              {action.label}
            </button>
          )}
        </For>
        <button type="button" class="el-sheet-item el-sheet-cancel" onClick={() => props.onClose()}>
          Cancel
        </button>
      </div>
    </div>
  )
}

export interface EditorRequest {
  title: string
  value: string | (() => Promise<string>)
  multiline?: boolean
  save(value: string): Promise<unknown>
}

export function EditorSheet(props: { request: EditorRequest; onClose(): void }) {
  const [value, setValue] = createSignal(
    typeof props.request.value === 'string' ? props.request.value : '',
  )
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(typeof props.request.value !== 'string')
  let field: HTMLTextAreaElement | HTMLInputElement | undefined

  onMount(async () => {
    const initial = props.request.value
    if (typeof initial !== 'string') {
      try {
        setValue(await initial())
      } catch (reason) {
        setError(String((reason as Error)?.message ?? reason))
      }
      setBusy(false)
    }
    field?.focus()
  })

  const save = async (event: Event) => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await props.request.save(field?.value ?? value())
      props.onClose()
    } catch (reason) {
      setError(String((reason as Error)?.message ?? reason))
      setBusy(false)
    }
  }

  return (
    <div
      class="el-backdrop"
      onClick={(event) => event.target === event.currentTarget && props.onClose()}
    >
      <form class="el-sheet el-editor" onSubmit={save}>
        <div class="el-sheet-title">{props.request.title}</div>
        <Show
          when={props.request.multiline}
          fallback={
            <input
              ref={(element) => (field = element)}
              class="el-editor-field"
              value={value()}
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              aria-label={props.request.title}
            />
          }
        >
          <textarea
            ref={(element) => (field = element)}
            class="el-editor-field el-editor-area"
            value={value()}
            autocapitalize="off"
            autocomplete="off"
            spellcheck={false}
            aria-label={props.request.title}
          />
        </Show>
        <Show when={error()}>
          <div class="v-error el-editor-error">{error()}</div>
        </Show>
        <div class="el-editor-actions">
          <button type="button" class="button" onClick={() => props.onClose()}>
            Cancel
          </button>
          <button type="submit" class="button el-primary" disabled={busy()}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}
