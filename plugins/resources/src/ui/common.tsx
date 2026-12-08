import { ChevronLeftIcon, ChevronRightIcon } from '@hinano/ui/icons'
import type { JSX } from 'solid-js'
import { createSignal, onCleanup, Show } from 'solid-js'

export function errorMessage(reason: unknown): string {
  return String((reason as Error)?.message ?? reason)
}

/** Button that asks for a second tap before running a destructive action. */
export function ConfirmButton(props: {
  label: string
  confirm?: string
  onConfirm: () => void
  class?: string
}) {
  const [armed, setArmed] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(timer))

  const click = () => {
    clearTimeout(timer)
    if (armed()) {
      setArmed(false)
      props.onConfirm()
      return
    }
    setArmed(true)
    timer = setTimeout(() => setArmed(false), 3000)
  }

  return (
    <button
      type="button"
      class={`button rs-danger ${props.class ?? ''}`}
      classList={{ 'rs-armed': armed() }}
      onClick={click}
    >
      {armed() ? (props.confirm ?? 'Tap to confirm') : props.label}
    </button>
  )
}

/** Toolbar row with a back button and the current location. */
export function Crumbs(props: { trail: string[]; onBack?: () => void; children?: JSX.Element }) {
  return (
    <div class="toolbar rs-crumbs">
      <Show when={props.onBack}>
        <button
          type="button"
          class="icon-button"
          aria-label="Back"
          onClick={() => props.onBack?.()}
        >
          <ChevronLeftIcon />
        </button>
      </Show>
      <span class="rs-trail" title={props.trail.join(' › ')}>
        {props.trail.join(' › ')}
      </span>
      <span class="toolbar-spacer" />
      {props.children}
    </div>
  )
}

/** Previous and next page buttons with an "11–20 of 120" label. */
export function Pager(props: {
  skip: number
  size: number
  shown: number
  total: number
  onChange: (skip: number) => void
}) {
  const label = () =>
    props.total === 0
      ? '0 entries'
      : `${props.skip + 1}–${props.skip + props.shown} of ${props.total}`

  return (
    <div class="rs-pager">
      <button
        type="button"
        class="icon-button"
        aria-label="Previous page"
        disabled={props.skip === 0}
        onClick={() => props.onChange(Math.max(0, props.skip - props.size))}
      >
        <ChevronLeftIcon />
      </button>
      <span class="rs-pager-label">{label()}</span>
      <button
        type="button"
        class="icon-button"
        aria-label="Next page"
        disabled={props.skip + props.shown >= props.total}
        onClick={() => props.onChange(props.skip + props.size)}
      >
        <ChevronRightIcon />
      </button>
    </div>
  )
}

/** Inline error or notice line. */
export function Notice(props: { text: string; kind?: 'error' | 'info' }) {
  return (
    <Show when={props.text}>
      <div class={props.kind === 'info' ? 'rs-notice' : 'rs-notice rs-notice-error'} role="status">
        {props.text}
      </div>
    </Show>
  )
}
