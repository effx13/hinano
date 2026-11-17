import type { Theme } from './contract'
import { injectStyle } from './style'

/** Global key the frame's scripts read their inputs from. */
export const FRAME_GLOBALS_KEY = '__NOAH_FRAME__'

export type FrameScript = { url: string; integrity?: string } | { text: string }

/** Values shared between a plugin and the scripts running inside its frame. */
export interface FrameGlobals {
  theme?: Theme
  /** Set by the frame's entry script. Called before the frame is removed. */
  dispose?: () => void
  /** Set by the frame's entry script to follow theme changes. */
  setTheme?: (theme: Theme) => void
  [key: string]: unknown
}

export interface FrameOptions {
  title?: string
  nonce?: string
  /** Values exposed to scripts in the frame as `window.__NOAH_FRAME__`. */
  globals?: Record<string, unknown>
  /** Scripts that run in order inside the frame's own window. */
  scripts?: FrameScript[]
}

export interface PluginFrame {
  readonly iframe: HTMLIFrameElement
  readonly window: Window & typeof globalThis
  readonly document: Document
  readonly body: HTMLElement
  readonly globals: FrameGlobals
  /** Resolves once every script from `options.scripts` has run. */
  readonly ready: Promise<void>
  addStyle(css: string): () => void
  addScript(script: FrameScript): Promise<void>
  setTheme(theme: Theme): void
  /** Calls the frame's `dispose`, then removes the iframe. */
  destroy(): void
}

const FRAME_STYLE = `
html, body { margin: 0; height: 100%; }
body { overflow: auto; font: 12px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
`

/**
 * Creates a same-origin iframe inside the panel and can run scripts in its own
 * window. Use it to embed an upstream devtools UI: its styles, portals and
 * event delegation stay inside the frame, away from both the page and noah.
 *
 * @example
 * const frame = createFrame(container, {
 *   globals: { client: queryClient },
 *   scripts: [{ url: new URL('./frame.js', import.meta.url).href }],
 * })
 * return () => frame.destroy()
 */
export function createFrame(container: HTMLElement, options: FrameOptions = {}): PluginFrame {
  const iframe = container.ownerDocument.createElement('iframe')
  iframe.title = options.title ?? 'noah plugin'
  iframe.style.cssText = 'display:block;width:100%;height:100%;border:0;background:transparent'
  container.appendChild(iframe)

  const win = iframe.contentWindow as Window & typeof globalThis
  const doc = win.document

  if (!doc.head) doc.documentElement.appendChild(doc.createElement('head'))
  if (!doc.body) doc.documentElement.appendChild(doc.createElement('body'))

  const meta = doc.createElement('meta')
  meta.setAttribute('name', 'viewport')
  meta.setAttribute('content', 'width=device-width,initial-scale=1')
  doc.head.appendChild(meta)
  injectStyle(doc, FRAME_STYLE, options.nonce)

  const globals: FrameGlobals = { ...options.globals }
  ;(win as unknown as Record<string, unknown>)[FRAME_GLOBALS_KEY] = globals

  const addScript = (source: FrameScript) =>
    new Promise<void>((resolve, reject) => {
      const script = doc.createElement('script')
      if (options.nonce) script.setAttribute('nonce', options.nonce)

      if ('text' in source) {
        script.textContent = source.text
        doc.head.appendChild(script)
        resolve()
        return
      }

      script.src = source.url
      if (source.integrity) {
        script.integrity = source.integrity
        script.crossOrigin = 'anonymous'
      }
      script.addEventListener('load', () => resolve())
      script.addEventListener('error', () => reject(new Error(`Failed to load ${source.url}`)))
      doc.head.appendChild(script)
    })

  const ready = (options.scripts ?? []).reduce<Promise<void>>(
    (previous, script) => previous.then(() => addScript(script)),
    Promise.resolve(),
  )

  return {
    iframe,
    window: win,
    document: doc,
    body: doc.body,
    globals,
    ready,
    addStyle: (css) => injectStyle(doc, css, options.nonce),
    addScript,
    setTheme(theme) {
      globals.theme = theme
      doc.documentElement.dataset.theme = theme
      doc.documentElement.style.colorScheme = theme
      globals.setTheme?.(theme)
    },
    destroy() {
      try {
        globals.dispose?.()
      } finally {
        iframe.remove()
      }
    },
  }
}

/**
 * Reads the values a plugin passed to {@link createFrame}. Call it from the
 * script that runs inside the frame.
 *
 * @example
 * const host = frameGlobals<{ client: QueryClient }>()
 * const panel = mountPanel(document.body, host.client)
 * host.dispose = () => panel.unmount()
 */
export function frameGlobals<T extends Record<string, unknown>>(): FrameGlobals & T {
  const host = globalThis as unknown as Record<string, (FrameGlobals & T) | undefined>
  return host[FRAME_GLOBALS_KEY] || (host[FRAME_GLOBALS_KEY] = {} as FrameGlobals & T)
}
