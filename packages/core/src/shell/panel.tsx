import { CloseIcon } from '@hinano/ui/icons'
import { For, Show } from 'solid-js'
import { createDrag } from '../utils/drag'
import { useKernel } from './context'
import { PluginView } from './plugin-view'

const MIN_HEIGHT = 160
const TOP_GAP = 24

export function Panel() {
  const kernel = useKernel()

  const height = () => {
    const viewport = kernel.viewport().height
    const max = viewport - TOP_GAP
    const preferred = kernel.settings.height || Math.round(viewport * 0.5)
    return Math.max(Math.min(preferred, max), Math.min(MIN_HEIGHT, max))
  }

  // Scaling with a transform keeps drag coordinates in page pixels.
  const style = () => {
    const { scale } = kernel.settings
    return {
      width: `${kernel.viewport().width / scale}px`,
      height: `${height() / scale}px`,
      transform: scale === 1 ? undefined : `scale(${scale})`,
    }
  }

  let start = 0

  const resize = createDrag({
    threshold: 0,
    onStart: () => (start = height()),
    onMove: (_, dy) =>
      kernel.setSettings('height', Math.round(start - dy * kernel.viewport().scale)),
  })

  return (
    <section
      class="panel"
      role="dialog"
      aria-label="Devtools"
      hidden={!kernel.settings.open}
      style={style()}
    >
      <div
        class="resizer"
        onPointerDown={resize.onPointerDown}
        onPointerMove={resize.onPointerMove}
        onPointerUp={resize.onPointerUp}
        onPointerCancel={resize.onPointerCancel}
      />

      <header class="tabbar">
        <nav class="tabs" role="tablist">
          <For each={kernel.panels()}>
            {(entry) => (
              <button
                type="button"
                role="tab"
                class="tab"
                aria-selected={entry.plugin.id === kernel.activeId()}
                onClick={() => kernel.setSettings('activeId', entry.plugin.id)}
              >
                {entry.plugin.name}
                <Show when={entry.badge()}>
                  <span class="tab-badge">{entry.badge()}</span>
                </Show>
              </button>
            )}
          </For>
        </nav>
        <button
          type="button"
          class="icon-button"
          aria-label="Close devtools"
          onClick={() => kernel.hide()}
        >
          <CloseIcon />
        </button>
      </header>

      <div class="views">
        <For each={kernel.panels()}>
          {(entry) => (
            <PluginView
              entry={entry}
              active={kernel.settings.open && entry.plugin.id === kernel.activeId()}
            />
          )}
        </For>
      </div>
    </section>
  )
}
