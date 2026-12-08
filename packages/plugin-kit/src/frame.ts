import type { Theme } from './contract'
import { injectStyle } from './style'
import { trustedScript, trustedScriptUrl } from './trusted'

/**
 * Global key (`window.__HINANO_FRAME__`) inside a plugin frame that holds the
 * {@link FrameGlobals}. Scripts in the frame should use {@link frameGlobals} instead.
 */
export const FRAME_GLOBALS_KEY = '__HINANO_FRAME__'

/**
 * A script to run inside a plugin frame: either a URL, loaded with a `<script src>` and
 * optionally verified with subresource integrity, or inline source text.
 *
 * @remarks
 * Inline `text` needs `'unsafe-inline'` or the nonce in the page's CSP `script-src`. URLs
 * need their origin allowed. Pass the nonce through {@link FrameOptions.nonce}.
 */
export type FrameScript = { url: string; integrity?: string } | { text: string }

/**
 * Values shared between a plugin and the scripts running inside its frame. The plugin fills
 * it through {@link FrameOptions.globals}; scripts in the frame read it with
 * {@link frameGlobals} and can set the callbacks below for the plugin to call.
 */
export interface FrameGlobals {
  /** The theme last passed to {@link PluginFrame.setTheme}. Unset until it is first called. */
  theme?: Theme
  /**
   * Set by the frame's entry script to unmount its UI. Called by
   * {@link PluginFrame.destroy} before the iframe is removed.
   */
  dispose?: () => void
  /** Set by the frame's entry script to follow theme changes from {@link PluginFrame.setTheme}. */
  setTheme?: (theme: Theme) => void
  /** Anything else the plugin passes in, such as a `QueryClient` from the page. */
  [key: string]: unknown
}

/** Options for {@link createFrame}. */
export interface FrameOptions {
  /**
   * Accessible title of the iframe, announced by screen readers.
   *
   * @default 'hinano plugin'
   */
  title?: string
  /**
   * CSP nonce added to every `<script>` and fallback `<style>` created in the frame. Pass
   * `context.ui.nonce`.
   */
  nonce?: string
  /**
   * Values exposed to scripts in the frame as `window.__HINANO_FRAME__`. Objects are passed by
   * reference, not copied, so page objects such as a store keep working across the frame
   * boundary.
   */
  globals?: Record<string, unknown>
  /**
   * Scripts that run one after another inside the frame's own window. Each URL script waits
   * for the previous one to load. {@link PluginFrame.ready} settles when all have run.
   */
  scripts?: FrameScript[]
}

/** A same-origin iframe created by {@link createFrame}, with helpers to drive it. */
export interface PluginFrame {
  /** The iframe element, appended to the container and sized to fill it. */
  readonly iframe: HTMLIFrameElement
  /** The frame's own window. Globals the frame scripts define live here, not on the page. */
  readonly window: Window & typeof globalThis
  /** The frame's document. Create elements for it with {@link hIn}. */
  readonly document: Document
  /** The frame's `<body>`, a convenient mount point. */
  readonly body: HTMLElement
  /** The same object scripts in the frame get from {@link frameGlobals}. */
  readonly globals: FrameGlobals
  /**
   * Resolves once every script from {@link FrameOptions.scripts} has run. Rejects when one
   * fails to load; later scripts are then skipped.
   */
  readonly ready: Promise<void>
  /**
   * Adds a stylesheet to the frame's document.
   *
   * @param css - Stylesheet text.
   * @returns A function that removes it.
   */
  addStyle(css: string): () => void
  /**
   * Runs another script in the frame, independently of `options.scripts`.
   *
   * @param script - A URL or inline source.
   * @returns Resolves when the script has loaded and run. Rejects when it fails to load.
   */
  addScript(script: FrameScript): Promise<void>
  /**
   * Applies a theme to the frame: stores it in {@link FrameGlobals.theme}, sets
   * `data-theme` and `color-scheme` on the frame's `<html>`, and calls
   * {@link FrameGlobals.setTheme} if the frame defined it. Wire it to
   * `context.ui.onThemeChange`.
   */
  setTheme(theme: Theme): void
  /**
   * Calls the frame's `dispose`, then removes the iframe, even if `dispose` throws. Return it
   * from `render` as the cleanup.
   */
  destroy(): void
}

const FRAME_STYLE = `
html, body { margin: 0; height: 100%; }
body { overflow: auto; font: 12px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
`

/**
 * Creates a same-origin `about:blank` iframe inside the panel and can run scripts in its own
 * window.
 *
 * Use it to embed an upstream devtools UI, such as the TanStack Query or React DevTools
 * panels: its global styles, portals, `document`-level event delegation and framework copy
 * stay inside the frame, away from both the page and hinano. Page objects are handed over by
 * reference through `globals`, so the embedded UI talks to the real app state.
 *
 * The frame gets a viewport meta tag and a minimal base style (no margins, full height,
 * system font) before any script runs.
 *
 * @param container - Element to append the iframe to, usually the panel container from
 * `render`. The iframe fills it.
 * @param options - Scripts to run, values to share, CSP nonce and title.
 * @returns A handle to the frame. Call {@link PluginFrame.destroy} in the render cleanup.
 *
 * @remarks
 * The container must already be in the document, otherwise the iframe has no window yet.
 * On pages with a strict CSP, pass `nonce: context.ui.nonce` and make sure the script URLs
 * are allowed by `script-src`. Scripts go through the `hinano` Trusted Types policy, so pages
 * that restrict policy names need `trusted-types hinano`.
 *
 * @example
 * render(container, context) {
 *   const frame = createFrame(container, {
 *     nonce: context.ui.nonce,
 *     globals: { client: queryClient },
 *     scripts: [{ url: new URL('./frame.js', import.meta.url).href }],
 *   })
 *   frame.setTheme(context.ui.theme())
 *   const off = context.ui.onThemeChange((theme) => frame.setTheme(theme))
 *   return () => {
 *     off()
 *     frame.destroy()
 *   }
 * }
 *
 * @see {@link frameGlobals} for the script side.
 */
export function createFrame(container: HTMLElement, options: FrameOptions = {}): PluginFrame {
  const iframe = container.ownerDocument.createElement('iframe')
  iframe.title = options.title ?? 'hinano plugin'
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
        script.textContent = trustedScript(source.text)
        doc.head.appendChild(script)
        resolve()
        return
      }

      script.src = trustedScriptUrl(source.url)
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
 * Reads the values a plugin passed to {@link createFrame}. Call it from a script that runs
 * inside the frame, then set `dispose` and `setTheme` on the returned object so the plugin
 * can tear the UI down and forward theme changes.
 *
 * @returns The live {@link FrameGlobals} object of the current window. When called outside a
 * plugin frame, an empty object is created so the code still runs.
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
