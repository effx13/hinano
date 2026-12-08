import { Show } from 'solid-js'
import { useKernel } from './context'
import { Launcher } from './launcher'
import { Panel } from './panel'

export function Devtools() {
  const kernel = useKernel()

  const stageStyle = () => {
    const { width, height, left, top, scale } = kernel.viewport()
    return {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${left}px, ${top}px) scale(${1 / scale})`,
    }
  }

  return (
    <div class="hinano" data-theme={kernel.theme()}>
      <div class="stage" style={stageStyle()}>
        <Show when={!kernel.settings.open}>
          <Launcher />
        </Show>
        <Panel />
      </div>
    </div>
  )
}
