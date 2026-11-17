import { useDevtools } from '../context'
import { createDrag } from '../utils/drag'
import { TerminalIcon } from './icons'

const SIZE = 44
const MARGIN = 8

export function Launcher() {
  const { settings, setSettings, viewport, show } = useDevtools()

  const clamp = (x: number, y: number) => {
    const { width, height } = viewport()
    return {
      x: Math.min(Math.max(MARGIN, x), width - SIZE - MARGIN),
      y: Math.min(Math.max(MARGIN, y), height - SIZE - MARGIN),
    }
  }

  const position = () => {
    const saved = settings.launcher
    if (saved) return clamp(saved.x, saved.y)
    const { width, height } = viewport()
    return clamp(width - SIZE - 16, height - SIZE - 96)
  }

  let start = { x: 0, y: 0 }
  const drag = createDrag({
    onStart: () => (start = position()),
    onMove: (dx, dy) => {
      const { scale } = viewport()
      setSettings('launcher', clamp(start.x + dx * scale, start.y + dy * scale))
    },
    onTap: () => show(),
  })

  return (
    <button
      type="button"
      class="launcher"
      aria-label="Open devtools"
      style={{ transform: `translate(${position().x}px, ${position().y}px)` }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => event.detail === 0 && show()}
    >
      <TerminalIcon />
    </button>
  )
}
