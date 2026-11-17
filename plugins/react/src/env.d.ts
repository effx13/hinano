declare module '*?raw' {
  const source: string
  export default source
}

declare module 'react' {
  export type ComponentType<P> = (props: P) => unknown
  export function createElement<P>(type: ComponentType<P>, props: P): unknown
}

declare module 'react-dom/client' {
  export interface Root {
    render(element: unknown): void
    unmount(): void
  }
  export function createRoot(container: Element): Root
}

declare module 'react-devtools-inline/backend' {
  import type { Wall } from './wall'

  export function initialize(target: Window): void
  export function activate(target: Window, options?: { bridge?: unknown }): void
  export function createBridge(target: Window, wall?: Wall): unknown
}

declare module 'react-devtools-inline/frontend' {
  import type { ComponentType } from 'react'
  import type { Wall } from './wall'

  export interface DevToolsProps {
    browserTheme?: 'light' | 'dark'
    showTabBar?: boolean
    hideViewSourceAction?: boolean
    hideSettings?: boolean
    defaultTab?: 'components' | 'profiler'
  }

  export function createBridge(target: Window, wall?: Wall): unknown
  export function createStore(bridge: unknown, config?: Record<string, unknown>): unknown
  export function initialize(
    target: Window,
    options?: { bridge?: unknown; store?: unknown },
  ): ComponentType<DevToolsProps>
}
