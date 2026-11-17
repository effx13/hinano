import type { ResourceType } from './network'

export interface FrameResource {
  url: string
  type: ResourceType
  mimeType: string
  inline?: boolean
  contentSize?: number
}

export interface PageInfo {
  url: string
  title: string
  referrer: string
  userAgent: string
  language: string
  languages: string[]
  platform: string
  online: boolean
  cookieEnabled: boolean
  devicePixelRatio: number
  viewport: { width: number; height: number }
  screen: { width: number; height: number; orientation?: string }
  timezone: string
  colorScheme: 'light' | 'dark'
  touchPoints: number
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
  connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean }
  timing?: Record<string, number>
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
      params: { url: string; index?: number }
      result: { content: string; base64Encoded: boolean }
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
