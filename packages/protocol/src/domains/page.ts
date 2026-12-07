import type { ResourceType } from './network'

/** A script, stylesheet or other file the page loaded, or an inline `<script>`/`<style>`. */
export interface FrameResource {
  /** Stable id to pass to `Page.getResourceContent`. */
  id: string
  /** Absolute URL. Inline resources use the page URL. */
  url: string
  type: ResourceType
  /** MIME type guessed from the element or file extension, `''` when unknown. */
  mimeType: string
  /** `true` for inline `<script>` and `<style>` contents. */
  inline?: boolean
  /**
   * Decoded size in bytes, when the browser reports it. For inline resources, the length of
   * the text in characters.
   */
  contentSize?: number
}

/** A phase of the navigation, in milliseconds since the navigation started. */
export interface TimingPhase {
  /** Phase label, such as `'DNS'`, `'Request'` or `'DOMContentLoaded'`. */
  name: string
  /** Start, in milliseconds since navigation start, rounded to 0.1 ms. */
  start: number
  /** End, in milliseconds since navigation start, rounded to 0.1 ms. */
  end: number
}

/**
 * Snapshot of page, browser and device details, returned by `Page.getInfo`.
 *
 * @remarks
 * Optional fields are absent when the browser does not expose the underlying API
 * (`navigator.deviceMemory`, `performance.memory` and `navigator.connection` are
 * Chromium-only).
 */
export interface PageInfo {
  /** `location.href`. */
  url: string
  /** `document.title`. */
  title: string
  /** `document.referrer`, `''` when there is none. */
  referrer: string
  /** `document.readyState`: `'loading'`, `'interactive'` or `'complete'`. */
  readyState: string
  /** `document.characterSet`, such as `'UTF-8'`. */
  charset: string
  userAgent: string
  /** Preferred language, such as `'en-US'`. */
  language: string
  /** All preferred languages, most preferred first. */
  languages: string[]
  /** `navigator.userAgentData.platform` when available, otherwise `navigator.platform`. */
  platform: string
  /** `navigator.vendor`, `''` when absent. */
  vendor: string
  /** `navigator.onLine`. */
  online: boolean
  cookieEnabled: boolean
  /** Whether the page runs in a secure context (HTTPS or localhost). */
  secureContext: boolean
  /** Logical CPU cores. */
  hardwareConcurrency?: number
  /** Approximate device RAM in gigabytes. */
  deviceMemory?: number
  devicePixelRatio: number
  /** Layout viewport (`innerWidth` × `innerHeight`) in CSS pixels. */
  viewport: { width: number; height: number }
  /** Visual viewport in CSS pixels and the pinch-zoom scale. */
  visualViewport?: { width: number; height: number; scale: number }
  /** Screen size in CSS pixels, and the orientation type such as `'portrait-primary'`. */
  screen: {
    width: number
    height: number
    availWidth: number
    availHeight: number
    orientation?: string
  }
  /** IANA time zone, such as `'Europe/Berlin'`. `''` when unknown. */
  timezone: string
  /** Result of `prefers-color-scheme`. */
  colorScheme: 'light' | 'dark'
  /** Whether `prefers-reduced-motion: reduce` matches. */
  reducedMotion: boolean
  /** `navigator.maxTouchPoints`; `0` on devices without touch. */
  touchPoints: number
  /** JavaScript heap usage in bytes. */
  memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }
  /**
   * Network Information API values: `effectiveType` such as `'4g'`, `downlink` in Mbit/s,
   * `rtt` in milliseconds.
   */
  connection?: {
    effectiveType?: string
    type?: string
    downlink?: number
    rtt?: number
    saveData?: boolean
  }
  /**
   * Navigation Timing summary: `type` such as `'navigate'` or `'reload'`, `duration` in
   * milliseconds until the load event ended, `transferSize` in bytes, and the phases that
   * happened.
   */
  navigation?: { type: string; duration: number; transferSize?: number; phases: TimingPhase[] }
  /** Whether the page runs as an installed app (iOS home screen or `display-mode: standalone`). */
  standalone: boolean
}

declare module '../messages' {
  interface ProtocolMethods {
    /** Enables the Page domain. The built-in Page domain has no events, so this only marks it enabled. */
    'Page.enable': { params: Record<string, never>; result: Record<string, never> }
    /** Disables the Page domain. */
    'Page.disable': { params: Record<string, never>; result: Record<string, never> }
    /** Collects a fresh {@link PageInfo} snapshot. */
    'Page.getInfo': { params: Record<string, never>; result: { info: PageInfo } }
    /**
     * Lists the page document, external and inline scripts and stylesheets, and other files
     * from Resource Timing (up to 2000 URLs).
     */
    'Page.getResourceTree': {
      params: Record<string, never>
      result: { frameTree: { url: string; resources: FrameResource[] } }
    }
    /**
     * Reads a resource's text. External files are fetched again, so cross-origin files without
     * CORS fail with an error. The document falls back to the live DOM when it cannot be fetched.
     */
    'Page.getResourceContent': {
      params: { id: string }
      result: {
        /** The text, cut to 1,000,000 characters. */
        content: string
        /** Always `false` for the built-in agent; content is returned as text. */
        base64Encoded: boolean
        /** Set when the content was cut at the size limit. */
        truncated?: boolean
      }
    }
    /**
     * Reloads the page shortly (about 50 ms) after replying, so the response can still be
     * delivered. `ignoreCache` is accepted but currently has no effect.
     */
    'Page.reload': { params: { ignoreCache?: boolean }; result: Record<string, never> }
    /** Navigates the page to a URL. The built-in agent does not currently implement it. */
    'Page.navigate': { params: { url: string }; result: Record<string, never> }
  }

  interface ProtocolEvents {
    /** CDP's `DOMContentLoaded` notification. The built-in agent does not currently emit it. */
    'Page.domContentEventFired': { timestamp: number }
    /** CDP's `load` notification. The built-in agent does not currently emit it. */
    'Page.loadEventFired': { timestamp: number }
    /** CDP's navigation notification. The built-in agent does not currently emit it; see `Network.navigated`. */
    'Page.frameNavigated': { url: string }
  }
}
