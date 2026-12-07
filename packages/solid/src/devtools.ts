import type { InitOptions } from '@noah/devtools'
import { getOwner, onCleanup, onMount } from 'solid-js'
import { attach } from './attach'
import type { JSX } from 'solid-js'

/** Props for {@link NoahDevtools}. Read once, when the first instance mounts. */
export type NoahDevtoolsProps = Omit<InitOptions, 'agent'>

export function NoahDevtools(props: NoahDevtoolsProps): JSX.Element {
  let release: (() => void) | undefined
  let cancelled = false
  attach(getOwner())

  onMount(() => {
    const options = { ...props }
    void import('@noah/devtools').then((devtools) => {
      if (!cancelled) release = devtools.mount(options)
    })
  })
  onCleanup(() => {
    cancelled = true
    release?.()
  })

  return null
}
