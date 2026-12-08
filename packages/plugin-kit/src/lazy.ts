import type { Cleanup } from './contract'

/**
 * Wraps a dynamic import so the module is fetched once and shared by every caller. A failed
 * load is forgotten, so the next call tries again.
 *
 * Use it with {@link mountLazy} to keep a panel's code out of the first download: the plugin
 * object, its agent and its commands stay small and load with hinano, and the panel arrives the
 * first time its tab opens.
 *
 * @param load - Usually `() => import('./lazy')`.
 * @returns A function that resolves with the module.
 *
 * @example
 * const loadPanel = lazy(() => import('./lazy'))
 *
 * setup(context) {
 *   return context.commands.register('my-tool.reveal', async (id) => {
 *     const { reveal } = await loadPanel()
 *     reveal(id)
 *   })
 * }
 */
export function lazy<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () =>
    (pending ??= load().catch((error: unknown) => {
      pending = undefined
      throw error
    }))
}

/**
 * Mounts a panel whose code loads on demand. Shows "Loading…" until the module arrives, then
 * calls `mount` with it. If the download fails, shows the error with a "Try again" button.
 *
 * @param container - The container passed to `render`.
 * @param load - A function from {@link lazy}.
 * @param mount - Renders the panel from the loaded module and may return a cleanup.
 * @returns A cleanup for `render` to return. It also cancels a mount that is still waiting
 * for its module.
 *
 * @example
 * const loadPanel = lazy(() => import('./lazy'))
 *
 * export const myTool = definePlugin({
 *   id: 'my-tool',
 *   name: 'My tool',
 *   render: (container, context) =>
 *     mountLazy(container, loadPanel, (panel) => panel.mount(container, context)),
 * })
 */
export function mountLazy<T>(
  container: HTMLElement,
  load: () => Promise<T>,
  mount: (module: T) => void | Cleanup,
): Cleanup {
  let disposed = false
  let cleanup: void | Cleanup
  const status = container.ownerDocument.createElement('div')
  status.className = 'empty'
  status.setAttribute('role', 'status')

  const attempt = () => {
    status.textContent = 'Loading…'
    container.append(status)
    load().then(
      (module) => {
        if (disposed) return
        status.remove()
        cleanup = mount(module)
      },
      (error: unknown) => {
        if (disposed) return
        status.textContent = `Could not load this panel. ${error instanceof Error ? error.message : String(error)}`
        const retry = container.ownerDocument.createElement('button')
        retry.type = 'button'
        retry.className = 'button'
        retry.textContent = 'Try again'
        retry.addEventListener('click', attempt)
        status.append(retry)
      },
    )
  }

  attempt()
  return () => {
    disposed = true
    status.remove()
    cleanup?.()
  }
}
