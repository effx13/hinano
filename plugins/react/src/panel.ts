import type { ReactHookHandle } from '@hinano/hooks'
import type { Cleanup, PluginContext } from '@hinano/plugin-kit'
import { createDisposables, createFrame, h, injectStyle } from '@hinano/plugin-kit'
import frameSource from '../dist/frame.js?raw'
import type { ReactBackend } from './backend'
import { attachBackend, hasUntrackedReact, hookState } from './backend'
import { createWallPair } from './wall'

const CSS = `
.hinano-react { display: flex; flex-direction: column; height: 100%; }
.hinano-react-frame { flex: 1 1 auto; min-height: 0; }
.hinano-react-notice {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  padding: 8px 12px; font: 13px/1.4 var(--hinano-font);
  background: var(--hinano-warning-bg); color: var(--hinano-warning-text);
  border-bottom: 1px solid var(--hinano-warning-border);
}
.hinano-react-notice[hidden] { display: none; }
.hinano-react-notice p { flex: 1 1 220px; margin: 0; }
.hinano-react-notice button {
  min-height: 32px; padding: 0 12px; border-radius: 6px; font: inherit; cursor: pointer;
  border: 1px solid var(--hinano-border); background: var(--hinano-bg); color: var(--hinano-text);
}
@media (pointer: coarse) { .hinano-react-notice button { min-height: 44px; } }
`

interface Notice {
  text: string
  action?: { label: string; run: () => void }
}

const MESSAGES = {
  late: 'React started before hinano, so DevTools cannot see it. Load the hinano script before your app (first in <head>), then reload.',
  waiting: 'Waiting for React. No React app has rendered on this page yet.',
  busy: 'The React DevTools browser extension is already connected to this page. Use it, or attach here instead.',
  blocked:
    'The page blocked the DevTools UI (Content Security Policy). Add a nonce to the hinano script tag.',
  failed: 'Could not connect to React DevTools on this page.',
}

/** Renders the React DevTools frontend in a frame and connects it to the page. */
export function renderPanel(container: HTMLElement, context: PluginContext): Cleanup {
  const disposables = createDisposables()
  disposables.add(injectStyle(context.ui.root, CSS, context.ui.nonce))

  const notice = h('div', { className: 'hinano-react-notice', hidden: true })
  const frameHost = h('div', { className: 'hinano-react-frame' })
  container.appendChild(h('div', { className: 'hinano-react' }, notice, frameHost))

  const show = (value?: Notice) => {
    notice.hidden = !value
    notice.replaceChildren()
    if (!value) return

    notice.append(h('p', null, value.text))
    if (value.action) {
      const { label, run } = value.action
      notice.append(h('button', { type: 'button', on: { click: run } }, label))
    }
  }

  const stub = context.hook<ReactHookHandle>('react')?.stub
  let disposed = false

  const describe = (backend: ReactBackend): Notice | undefined => {
    if (backend.renderers() > 0) return undefined
    if (hasUntrackedReact(document)) {
      return { text: MESSAGES.late, action: { label: 'Reload', run: () => location.reload() } }
    }
    return { text: MESSAGES.waiting }
  }

  const start = async () => {
    show()

    const frame = createFrame(frameHost, {
      title: 'React DevTools',
      nonce: context.ui.nonce,
      globals: { nonce: context.ui.nonce, theme: context.ui.theme() },
    })
    const walls = createWallPair(frame.window, window)
    frame.globals.wall = walls.frontend

    disposables.add(() => {
      walls.close()
      frame.destroy()
    })

    await frame.addScript({ text: frameSource })
    if (disposed) return
    if (!frame.globals.setTheme) return show({ text: MESSAGES.blocked })

    frame.setTheme(context.ui.theme())
    disposables.add(context.ui.onThemeChange((theme) => frame.setTheme(theme)))

    let backend: ReactBackend
    try {
      backend = await attachBackend(window, stub, walls.backend)
    } catch (error) {
      console.warn('hinano: React DevTools failed to attach', error)
      return show({ text: MESSAGES.failed })
    }

    if (disposed) return backend.dispose()
    // Run before the frame cleanup so the agent shuts down while the wall is still open.
    disposables.add(() => backend.dispose())

    show(describe(backend))
    disposables.add(backend.onRenderer(() => show(describe(backend))))
  }

  if (hookState(window, stub) === 'busy') {
    show({ text: MESSAGES.busy, action: { label: 'Attach anyway', run: () => void start() } })
  } else {
    void start()
  }

  return () => {
    disposed = true
    disposables.dispose()
  }
}
