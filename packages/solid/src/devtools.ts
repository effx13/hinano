import type { InitOptions } from '@hinano/devtools'
import { getOwner, onCleanup, onMount } from 'solid-js'
import { attach } from './attach'
import type { JSX } from 'solid-js'

/** Props for {@link HinanoDevtools}. Read once, when the first instance mounts. */
export type HinanoDevtoolsProps = Omit<InitOptions, 'agent'>

export function HinanoDevtools(props: HinanoDevtoolsProps): JSX.Element {
  let release: (() => void) | undefined
  let cancelled = false
  attach(getOwner())

  onMount(() => {
    const options = { ...props }
    void import('@hinano/devtools').then((devtools) => {
      if (!cancelled) release = devtools.mount(options)
    })
  })
  onCleanup(() => {
    cancelled = true
    release?.()
  })

  return null
}
