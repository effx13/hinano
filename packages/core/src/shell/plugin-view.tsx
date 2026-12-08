import type { Cleanup } from '@hinano/plugin-kit'
import { createEffect, onCleanup } from 'solid-js'
import type { PluginEntry } from '../kernel/kernel'

export function PluginView(props: { entry: PluginEntry; active: boolean }) {
  let container!: HTMLDivElement
  let mounted = false
  let cleanup: Cleanup | void

  // Panels render on first activation and stay mounted so they keep their state.
  createEffect(() => {
    if (!props.active || mounted) return
    mounted = true

    try {
      cleanup = props.entry.plugin.render?.(container, props.entry.context)
    } catch (error) {
      container.textContent = `Failed to render "${props.entry.plugin.name}": ${String(error)}`
    }
  })

  onCleanup(() => {
    if (cleanup) cleanup()
  })

  return <div class="view" role="tabpanel" hidden={!props.active} ref={container} />
}
