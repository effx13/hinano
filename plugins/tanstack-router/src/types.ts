import type { FrameGlobals } from '@hinano/plugin-kit'
import type { AnyRouter } from '@tanstack/router-core'

export interface RouterFrameGlobals extends FrameGlobals {
  router: AnyRouter
  styleNonce?: string
  setRouter?: (router: AnyRouter) => void
}
