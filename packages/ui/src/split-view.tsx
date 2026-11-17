import type { JSX } from 'solid-js'
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'

export type SplitDirection = 'row' | 'column' | 'auto'

export interface SplitViewProps {
  first: JSX.Element
  /** The secondary pane. When it is `false` or missing, the first pane takes the full size. */
  second?: JSX.Element | false
  /** `auto` stacks the panes vertically on narrow screens and side by side otherwise. */
  direction?: SplitDirection
  /** Initial size of the second pane, as a fraction of the container. */
  initial?: number
  /** Container width below which `auto` switches to a vertical stack. */
  breakpoint?: number
}

/** Two resizable panes, such as a list and its details, that adapt to phone screens. */
export function SplitView(props: SplitViewProps) {
  let container!: HTMLDivElement
  const [width, setWidth] = createSignal(1000)
  const [fraction, setFraction] = createSignal(props.initial ?? 0.5)

  onMount(() => {
    const win = container.ownerDocument.defaultView ?? window
    const update = () => setWidth(container.clientWidth)
    update()

    if (typeof win.ResizeObserver === 'function') {
      const observer = new win.ResizeObserver(update)
      observer.observe(container)
      onCleanup(() => observer.disconnect())
    } else {
      win.addEventListener('resize', update)
      onCleanup(() => win.removeEventListener('resize', update))
    }
  })

  const direction = createMemo(() => {
    const preferred = props.direction ?? 'auto'
    if (preferred !== 'auto') return preferred
    return width() < (props.breakpoint ?? 600) ? 'column' : 'row'
  })

  const startResize = (event: PointerEvent) => {
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture?.(event.pointerId)
    const rect = container.getBoundingClientRect()

    const move = (next: PointerEvent) => {
      const ratio =
        direction() === 'row'
          ? (rect.right - next.clientX) / rect.width
          : (rect.bottom - next.clientY) / rect.height
      setFraction(Math.min(0.85, Math.max(0.15, ratio)))
    }
    const stop = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', stop)
      handle.removeEventListener('pointercancel', stop)
    }

    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', stop)
    handle.addEventListener('pointercancel', stop)
  }

  return (
    <div ref={container} class="split" classList={{ 'split-column': direction() === 'column' }}>
      <div class="split-pane split-first">{props.first}</div>
      <Show when={props.second}>
        <div
          class="split-handle"
          role="separator"
          aria-orientation={direction() === 'row' ? 'vertical' : 'horizontal'}
          onPointerDown={startResize}
        />
        <div class="split-pane split-second" style={{ 'flex-basis': `${fraction() * 100}%` }}>
          {props.second}
        </div>
      </Show>
    </div>
  )
}
