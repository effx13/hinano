import type { FrameGlobals } from '@hinano/plugin-kit'
import type { QueryClient, onlineManager } from '@tanstack/query-core'

export type OnlineManager = typeof onlineManager

export interface QueryFrameGlobals extends FrameGlobals {
  client: QueryClient
  onlineManager: OnlineManager
  styleNonce?: string
  setClient?: (client: QueryClient) => void
}
