import { createSignal, onCleanup } from 'solid-js'
import type { Accessor } from 'solid-js'
export interface Viewport {
  width: number
  height: number
  left: number
  top: number
  scale: number
}

function read(): Viewport {
  const visual = window.visualViewport
  if (!visual) return { width: innerWidth, height: innerHeight, left: 0, top: 0, scale: 1 }
  const scale = visual.scale > 0 ? visual.scale : 1
  return {
    width: visual.width * scale,
    height: visual.height * scale,
    left: visual.offsetLeft,
    top: visual.offsetTop,
    scale,
  }
}

function same(a: Viewport, b: Viewport): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.left === b.left &&
    a.top === b.top &&
    a.scale === b.scale
  )
}

export function createViewport(): Accessor<Viewport> {
  const [viewport, setViewport] = createSignal(read(), { equals: same })
  let frame = 0
  const update = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      setViewport(read())
    })
  }
  const visual = window.visualViewport
  addEventListener('resize', update)
  addEventListener('orientationchange', update)
  visual?.addEventListener('resize', update)
  visual?.addEventListener('scroll', update)
  onCleanup(() => {
    cancelAnimationFrame(frame)
    removeEventListener('resize', update)
    removeEventListener('orientationchange', update)
    visual?.removeEventListener('resize', update)
    visual?.removeEventListener('scroll', update)
  })
  return viewport
}
