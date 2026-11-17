import type { NoahPlugin, PluginCleanup } from '@noah/plugin-kit'
import { createEffect, onCleanup } from 'solid-js'
import { useDevtools } from '../context'

export function PluginView(props: { plugin: NoahPlugin; active: boolean }) {
  const { pluginContext } = useDevtools()
  let container!: HTMLDivElement
  let mounted = false
  let cleanup: PluginCleanup | void

  createEffect(() => {
    if (!props.active || mounted) return
    mounted = true
    try {
      cleanup = props.plugin.render(container, pluginContext)
    } catch (error) {
      container.textContent = `Failed to render "${props.plugin.name}": ${String(error)}`
    }
  })

  onCleanup(() => {
    if (cleanup) cleanup()
    props.plugin.destroy?.()
  })

  return <div class="view" role="tabpanel" hidden={!props.active} ref={container} />
}
