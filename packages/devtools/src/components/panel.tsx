import { For } from 'solid-js'
import { useDevtools } from '../context'
import { createDrag } from '../utils/drag'
import { CloseIcon } from './icons'
import { PluginView } from './plugin-view'

const MIN_HEIGHT = 160
const TOP_GAP = 24

export function Panel() {
  const { settings, setSettings, plugins, viewport, hide } = useDevtools()

  const height = () => {
    const max = viewport().height - TOP_GAP
    const preferred = settings.height || Math.round(viewport().height * 0.5)
    return Math.max(Math.min(preferred, max), Math.min(MIN_HEIGHT, max))
  }

  const activeId = () => {
    const list = plugins()
    return list.some((plugin) => plugin.id === settings.activeId)
      ? settings.activeId
      : (list[0]?.id ?? '')
  }

  let start = 0
  const resize = createDrag({
    threshold: 0,
    onStart: () => (start = height()),
    onMove: (_, dy) => setSettings('height', Math.round(start - dy * viewport().scale)),
  })

  return (
    <section
      class="panel"
      role="dialog"
      aria-label="Devtools"
      hidden={!settings.open}
      style={{ height: `${height()}px` }}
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
          <For each={plugins()}>
            {(plugin) => (
              <button
                type="button"
                role="tab"
                class="tab"
                aria-selected={plugin.id === activeId()}
                onClick={() => setSettings('activeId', plugin.id)}
              >
                {plugin.name}
              </button>
            )}
          </For>
        </nav>
        <button type="button" class="icon-button" aria-label="Close devtools" onClick={hide}>
          <CloseIcon />
        </button>
      </header>
      <div class="views">
        <For each={plugins()}>
          {(plugin) => (
            <PluginView plugin={plugin} active={settings.open && plugin.id === activeId()} />
          )}
        </For>
      </div>
    </section>
  )
}
