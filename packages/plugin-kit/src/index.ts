import type { Session } from '@noah/protocol'

export type Theme = 'light' | 'dark'

export interface PluginContext {
  readonly session: Session
  readonly version: string
  readonly root: ShadowRoot
  theme(): Theme
  onThemeChange(listener: (theme: Theme) => void): () => void
  hook<T = unknown>(id: string): T | undefined
  show(pluginId?: string): void
  hide(): void
  load(nameOrUrl: string): Promise<void>
}

export type PluginCleanup = () => void

export interface NoahPlugin {
  id: string
  name: string
  render(container: HTMLElement, context: PluginContext): void | PluginCleanup
  destroy?(): void
}

export interface PluginQueue {
  push(...plugins: NoahPlugin[]): number
}

export interface PluginManifest {
  id: string
  name: string
  description?: string
  hook?: string
}

export const PLUGIN_QUEUE_KEY = '__NOAH_PLUGINS__'
export const HOOKS_KEY = '__NOAH_HOOKS__'

type QueueHost = Record<typeof PLUGIN_QUEUE_KEY, PluginQueue | NoahPlugin[] | undefined>

export function definePlugin(plugin: NoahPlugin): NoahPlugin {
  return plugin
}

export function pluginQueue(): PluginQueue {
  const host = globalThis as unknown as QueueHost
  return host[PLUGIN_QUEUE_KEY] || (host[PLUGIN_QUEUE_KEY] = [])
}

export function registerPlugin(plugin: NoahPlugin): void {
  pluginQueue().push(plugin)
}

function isDocument(node: Node): node is Document {
  return node.nodeType === 9
}

export function injectStyle(root: ShadowRoot | Document, css: string): () => void {
  const doc = isDocument(root) ? root : root.ownerDocument
  const style = doc.createElement('style')
  style.textContent = css
  const parent = isDocument(root) ? root.head || root.documentElement : root
  parent.appendChild(style)
  return () => style.remove()
}

export interface PluginFrame {
  readonly iframe: HTMLIFrameElement
  readonly window: Window & typeof globalThis
  readonly document: Document
  readonly body: HTMLElement
  addStyle(css: string): () => void
  setTheme(theme: Theme): void
  destroy(): void
}

const FRAME_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden}body{font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}</style></head><body></body></html>'

export function createFrame(container: HTMLElement, options: { title?: string } = {}): PluginFrame {
  const iframe = container.ownerDocument.createElement('iframe')
  iframe.title = options.title ?? 'noah plugin'
  iframe.setAttribute(
    'style',
    'display:block;width:100%;height:100%;border:0;background:transparent',
  )
  container.appendChild(iframe)
  const win = iframe.contentWindow as Window & typeof globalThis
  const doc = win.document
  doc.open()
  doc.write(FRAME_HTML)
  doc.close()
  return {
    iframe,
    window: win,
    document: doc,
    body: doc.body,
    addStyle: (css) => injectStyle(doc, css),
    setTheme(theme) {
      doc.documentElement.dataset.theme = theme
      doc.documentElement.style.colorScheme = theme
    },
    destroy() {
      iframe.remove()
    },
  }
}

export function getHook<T = unknown>(id: string): T | undefined {
  const registry = (globalThis as unknown as Record<string, Record<string, unknown> | undefined>)[
    HOOKS_KEY
  ]
  return registry?.[id] as T | undefined
}
