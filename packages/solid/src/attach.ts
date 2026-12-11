import { installHooks } from '@hinano/devtools/hooks'
import type { SolidDev, SolidHookHandle, SolidOwner } from '@hinano/devtools/hooks'
import { DEV, getOwner } from 'solid-js'

export function attach(owner: unknown = getOwner()): void {
  if (!DEV) return
  const hook = installHooks({ include: ['solid'] }).solid as SolidHookHandle | undefined
  hook?.attach(DEV as unknown as SolidDev, owner as SolidOwner | null)
}
