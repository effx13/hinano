import type { Plan, RequestDetails } from './decide'
import type { RequestLog } from './log'
import type { Pacer } from './pace'

export type Win = Window & typeof globalThis

/** What the fetch and XMLHttpRequest wrappers need to know. */
export interface Engine {
  active(): boolean
  plan(request: RequestDetails): Plan | undefined
  /** The download speed that applies to a request. */
  pacer(plan: Plan): Pacer
  log: RequestLog
}

export function absoluteUrl(target: Win, url: string): string {
  const parsed = new URL(url, target.document?.baseURI ?? target.location?.href)
  parsed.hash = ''
  return parsed.href
}

/** Whether a response to `method` with `status` has no body. */
export function isBodyless(method: string, status: number): boolean {
  return method === 'HEAD' || status === 204 || status === 205 || status === 304
}
