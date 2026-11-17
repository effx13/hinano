import { Show } from 'solid-js'
import { Launcher } from './components/launcher'
import { Panel } from './components/panel'
import { useDevtools } from './context'

export function Devtools() {
  const { settings, theme, viewport } = useDevtools()
  return (
    <div class="noah" data-theme={theme()}>
      <div
        class="stage"
        style={{
          width: `${viewport().width}px`,
          height: `${viewport().height}px`,
          transform: `translate(${viewport().left}px, ${viewport().top}px) scale(${1 / viewport().scale})`,
        }}
      >
        <Show when={!settings.open}>
          <Launcher />
        </Show>
        <Panel />
      </div>
    </div>
  )
}
