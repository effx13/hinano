export interface DragHandlers {
  onPointerDown(event: PointerEvent): void
  onPointerMove(event: PointerEvent): void
  onPointerUp(event: PointerEvent): void
  onPointerCancel(event: PointerEvent): void
}

export interface DragOptions {
  threshold?: number
  onStart?(): void
  onMove(dx: number, dy: number, event: PointerEvent): void
  onTap?(): void
}

export function createDrag(options: DragOptions): DragHandlers {
  const threshold = options.threshold ?? 4
  let origin: { x: number; y: number; id: number } | undefined
  let dragging = false

  const end = (event: PointerEvent, tap: boolean) => {
    if (!origin || origin.id !== event.pointerId) return
    if (tap && !dragging) options.onTap?.()
    origin = undefined
    dragging = false
  }

  return {
    onPointerDown(event) {
      if (event.button !== 0) return
      origin = { x: event.clientX, y: event.clientY, id: event.pointerId }
      dragging = false
      ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
    },
    onPointerMove(event) {
      if (!origin || origin.id !== event.pointerId) return
      const dx = event.clientX - origin.x
      const dy = event.clientY - origin.y
      if (!dragging) {
        if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return
        dragging = true
        options.onStart?.()
      }
      event.preventDefault()
      options.onMove(dx, dy, event)
    },
    onPointerUp: (event) => end(event, true),
    onPointerCancel: (event) => end(event, false),
  }
}
