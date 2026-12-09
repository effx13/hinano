import type { JSX } from 'solid-js'
import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'

/**
 * Layout of a {@link SplitView}: `'row'` puts the panes side by side (second
 * on the right), `'column'` stacks them (second at the bottom), and `'auto'`
 * picks one from the container width.
 */
export type SplitDirection = 'row' | 'column' | 'auto'

/** Props of {@link SplitView}. */
export interface SplitViewProps {
  /**
   * The primary pane, such as a list. It takes whatever space the second pane
   * leaves.
   */
  first: JSX.Element
  /**
   * The secondary pane, such as the details of the selected item. When it is
   * `false`, `undefined` or otherwise falsy, the resize handle is removed and
   * the first pane takes the full size, so pass something like
   * `selected() && <Details />` to open it on selection.
   */
  second?: JSX.Element | false
  /**
   * `'auto'` stacks the panes vertically when the container is narrower than
   * `breakpoint` and places them side by side otherwise, which suits both
   * phones and desktop.
   *
   * @default 'auto'
   */
  direction?: SplitDirection
  /**
   * Shrinks the second pane to the size of its content and removes the resize handle, for
   * example to leave only a tab strip. The size the user picked comes back when it turns
   * `false` again.
   *
   * @default false
   */
  collapsed?: boolean
  /**
   * Initial size of the second pane, as a fraction of the container between
   * `0` and `1`. It is read once when the view is created; after that the user
   * controls the size by dragging the handle, within 15% to 85%. The size is
   * not persisted.
   *
   * @default 0.5
   */
  initial?: number
  /**
   * Container width in CSS pixels below which `'auto'` switches to a vertical
   * stack. It is compared against the width of the split view itself, not the
   * window. Ignored for `'row'` and `'column'`.
   *
   * @default 600
   */
  breakpoint?: number
}

/**
 * Two resizable panes, such as a list and its details, that adapt to phone
 * screens.
 *
 * The view fills its parent and tracks its own width with a `ResizeObserver`
 * (falling back to window `resize` events), so it switches layout when the
 * devtools panel is resized or the phone rotates. Dragging the handle uses
 * pointer events with pointer capture, so it works with touch, pen and mouse.
 *
 * @param props - See {@link SplitViewProps}.
 * @returns A flex container holding both panes and the handle.
 *
 * @remarks
 * Give the parent a definite height (for example a flex child with
 * `min-height: 0`), otherwise the panes cannot scroll independently. Each
 * pane's content is only re-created when the elements you pass change, so
 * keep `first` stable and swap only `second`.
 *
 * @example
 * import { SplitView } from '@hinano/ui/split-view'
 *
 * <SplitView
 *   first={<RequestList />}
 *   second={selected() && <RequestDetails id={selected()!} />}
 *   initial={0.62}
 * />
 */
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
        <Show when={!props.collapsed}>
          <div
            class="split-handle"
            role="separator"
            aria-orientation={direction() === 'row' ? 'vertical' : 'horizontal'}
            onPointerDown={startResize}
          />
        </Show>
        <div
          class="split-pane split-second"
          style={{ 'flex-basis': props.collapsed ? 'auto' : `${fraction() * 100}%` }}
        >
          {props.second}
        </div>
      </Show>
    </div>
  )
}
