import type { FrameGlobals } from '@noah/plugin-kit'
import type { QueryClient, onlineManager } from '@tanstack/query-core'

export type OnlineManager = typeof onlineManager

export interface QueryFrameGlobals extends FrameGlobals {
  client: QueryClient
  onlineManager: OnlineManager
  styleNonce?: string
  setClient?: (client: QueryClient) => void
}
