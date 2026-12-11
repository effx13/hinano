import { ChevronLeftIcon, ChevronRightIcon, RefreshIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { ToolbarButton } from '@hinano/ui/toolbar'
import type { JSX } from 'solid-js'
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'

export function errorMessage(reason: unknown): string {
  return String((reason as Error)?.message ?? reason)
}

/** Returns the last error message, and a function that runs an action and catches its error. */
export function createTask() {
  const [error, setError] = createSignal('')
  const run = async (action: () => unknown) => {
    try {
      await action()
      setError('')
    } catch (reason) {
      setError(errorMessage(reason))
    }
  }
  return [error, run] as const
}

/** Button that asks for a second tap before running a destructive action. */
export function ConfirmButton(props: { label: string; confirm?: string; onConfirm: () => void }) {
  const [armed, setArmed] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))

  const click = () => {
    clearTimeout(timer)
    setArmed(!armed())
    if (armed()) timer = setTimeout(() => setArmed(false), 3000)
    else props.onConfirm()
  }

  return (
    <button
      type="button"
      class="button rs-danger"
      classList={{ 'rs-armed': armed() }}
      onClick={click}
    >
      {armed() ? (props.confirm ?? 'Tap to confirm') : props.label}
    </button>
  )
}

/** A scrolling page under a toolbar with a back button, the current location and Refresh. */
export function Page(props: {
  trail: string[]
  onBack?: () => void
  onRefresh?: () => void
  actions?: JSX.Element
  toolbar?: JSX.Element
  error: string
  notice?: string
  children: JSX.Element
}) {
  return (
    <>
      <div class="toolbar">
        <Show when={props.onBack}>
          <ToolbarButton label="Back" onClick={() => props.onBack!()}>
            <ChevronLeftIcon />
          </ToolbarButton>
        </Show>
        <span class="rs-trail">{props.trail.join(' › ')}</span>
        <span class="toolbar-spacer" />
        <Show when={props.onRefresh}>
          <ToolbarButton label="Refresh" onClick={() => props.onRefresh!()}>
            <RefreshIcon />
          </ToolbarButton>
        </Show>
        {props.actions}
      </div>
      <Show when={props.toolbar}>
        <div class="toolbar rs-subbar">{props.toolbar}</div>
      </Show>
      <Notice text={props.error} />
      <Notice kind="info" text={props.notice ?? ''} />
      <div class="rs-scroll">{props.children}</div>
    </>
  )
}

/** Tappable names, such as databases or caches. */
export function NameList(props: {
  title: string
  load: () => Promise<{ names: string[]; unsupported?: boolean }>
  empty: string
  unsupported: JSX.Element
  onOpen: (name: string) => void
}) {
  const [names, setNames] = createSignal<string[]>([])
  const [unsupported, setUnsupported] = createSignal(false)
  const [error, run] = createTask()

  const load = () =>
    run(async () => {
      const result = await props.load()
      setUnsupported(!!result.unsupported)
      setNames(result.names)
    })
  load()

  return (
    <Page trail={[props.title]} onRefresh={load} error={error()}>
      <For
        each={names()}
        fallback={unsupported() ? props.unsupported : <EmptyState title={props.empty} />}
      >
        {(name) => (
          <button type="button" class="rs-row" onClick={() => props.onOpen(name)}>
            <span class="rs-row-main">{name}</span>
            <ChevronRightIcon />
          </button>
        )}
      </For>
    </Page>
  )
}

const PAGE_SIZE = 50

/**
 * Loads a long list one page at a time.
 *
 * @param fetch - Reads a page. The list loads again when a signal it reads changes.
 */
export function createPages<T>(
  fetch: (range: { skipCount: number; pageSize: number }) => Promise<{ items: T[]; total: number }>,
) {
  const [skip, setSkip] = createSignal(0)
  const [page, setPage] = createSignal<{ items: T[]; total: number }>({ items: [], total: 0 })
  const [error, run] = createTask()
  let latest = 0

  const load = () =>
    run(async () => {
      const request = ++latest
      const next = await fetch({ skipCount: skip(), pageSize: PAGE_SIZE })
      if (request !== latest) return
      if (skip() && !next.items.length) setSkip(skip() - PAGE_SIZE)
      setPage(next)
    })
  createEffect(load)

  const label = () => {
    const { items, total } = page()
    return total ? `${skip() + 1}–${skip() + items.length} of ${total}` : '0 entries'
  }

  return {
    items: () => page().items,
    error,
    run,
    load,
    start: skip,
    first: () => setSkip(0),
    change: (action: () => Promise<unknown>) =>
      run(async () => {
        await action()
        await load()
      }),
    /** Previous and next page buttons with an "11–20 of 120" label. */
    pager: () => (
      <div class="rs-pager">
        <ToolbarButton
          label="Previous page"
          disabled={!skip()}
          onClick={() => setSkip(skip() - PAGE_SIZE)}
        >
          <ChevronLeftIcon />
        </ToolbarButton>
        <span class="rs-pager-label">{label()}</span>
        <ToolbarButton
          label="Next page"
          disabled={skip() + page().items.length >= page().total}
          onClick={() => setSkip(skip() + PAGE_SIZE)}
        >
          <ChevronRightIcon />
        </ToolbarButton>
      </div>
    ),
  }
}

/** Inline error or notice line. */
export function Notice(props: { text: string; kind?: 'info' }) {
  return (
    <Show when={props.text}>
      <div class={props.kind ? 'rs-notice' : 'rs-notice rs-notice-error'} role="status">
        {props.text}
      </div>
    </Show>
  )
}
