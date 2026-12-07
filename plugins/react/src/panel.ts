import type { ReactHookHandle } from '@noah/hooks'
import type { Cleanup, PluginContext } from '@noah/plugin-kit'
import { createDisposables, createFrame, h, injectStyle } from '@noah/plugin-kit'
import frameSource from '../dist/frame.js?raw'
import type { ReactBackend } from './backend'
import { attachBackend, hasUntrackedReact, hookState } from './backend'
import { createWallPair } from './wall'

const CSS = `
.noah-react { display: flex; flex-direction: column; height: 100%; }
.noah-react-frame { flex: 1 1 auto; min-height: 0; }
.noah-react-notice {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  padding: 8px 12px; font: 13px/1.4 var(--noah-font);
  background: var(--noah-warning-bg); color: var(--noah-warning-text);
  border-bottom: 1px solid var(--noah-warning-border);
}
.noah-react-notice[hidden] { display: none; }
.noah-react-notice p { flex: 1 1 220px; margin: 0; }
.noah-react-notice button {
  min-height: 32px; padding: 0 12px; border-radius: 6px; font: inherit; cursor: pointer;
  border: 1px solid var(--noah-border); background: var(--noah-bg); color: var(--noah-text);
}
@media (pointer: coarse) { .noah-react-notice button { min-height: 44px; } }
`

interface Notice {
  text: string
  action?: { label: string; run: () => void }
}

const MESSAGES = {
  late: 'React started before noah, so DevTools cannot see it. Load the noah script before your app (first in <head>), then reload.',
  waiting: 'Waiting for React. No React app has rendered on this page yet.',
  busy: 'The React DevTools browser extension is already connected to this page. Use it, or attach here instead.',
  blocked:
    'The page blocked the DevTools UI (Content Security Policy). Add a nonce to the noah script tag.',
  failed: 'Could not connect to React DevTools on this page.',
}

/** Renders the React DevTools frontend in a frame and connects it to the page. */
export function renderPanel(container: HTMLElement, context: PluginContext): Cleanup {
  const disposables = createDisposables()
  disposables.add(injectStyle(context.ui.root, CSS, context.ui.nonce))

  const notice = h('div', { className: 'noah-react-notice', hidden: true })
  const frameHost = h('div', { className: 'noah-react-frame' })
  container.appendChild(h('div', { className: 'noah-react' }, notice, frameHost))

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
      console.warn('noah: React DevTools failed to attach', error)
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
