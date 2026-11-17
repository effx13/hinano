import type { ResourceType } from './network'

/** A script, stylesheet or other file the page loaded, or an inline `<script>`/`<style>`. */
export interface FrameResource {
  /** Stable id to pass to `Page.getResourceContent`. */
  id: string
  url: string
  type: ResourceType
  mimeType: string
  inline?: boolean
  /** Decoded size in bytes, when the browser reports it. */
  contentSize?: number
}

/** A phase of the navigation, in milliseconds since the navigation started. */
export interface TimingPhase {
  name: string
  start: number
  end: number
}

export interface PageInfo {
  url: string
  title: string
  referrer: string
  readyState: string
  charset: string
  userAgent: string
  language: string
  languages: string[]
  platform: string
  vendor: string
  online: boolean
  cookieEnabled: boolean
  secureContext: boolean
  hardwareConcurrency?: number
  deviceMemory?: number
  devicePixelRatio: number
  viewport: { width: number; height: number }
  visualViewport?: { width: number; height: number; scale: number }
  screen: {
    width: number
    height: number
    availWidth: number
    availHeight: number
    orientation?: string
  }
  timezone: string
  colorScheme: 'light' | 'dark'
  reducedMotion: boolean
  touchPoints: number
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
  connection?: {
    effectiveType?: string
    type?: string
    downlink?: number
    rtt?: number
    saveData?: boolean
  }
  navigation?: { type: string; duration: number; transferSize?: number; phases: TimingPhase[] }
  standalone: boolean
}

declare module '../messages' {
  interface ProtocolMethods {
    'Page.enable': { params: Record<string, never>; result: Record<string, never> }
    'Page.disable': { params: Record<string, never>; result: Record<string, never> }
    'Page.getInfo': { params: Record<string, never>; result: { info: PageInfo } }
    'Page.getResourceTree': {
      params: Record<string, never>
      result: { frameTree: { url: string; resources: FrameResource[] } }
    }
    'Page.getResourceContent': {
      params: { id: string }
      result: {
        content: string
        base64Encoded: boolean
        /** Set when the content was cut at the size limit. */
        truncated?: boolean
      }
    }
    'Page.reload': { params: { ignoreCache?: boolean }; result: Record<string, never> }
    'Page.navigate': { params: { url: string }; result: Record<string, never> }
  }

  interface ProtocolEvents {
    'Page.domContentEventFired': { timestamp: number }
    'Page.loadEventFired': { timestamp: number }
    'Page.frameNavigated': { url: string }
  }
}
