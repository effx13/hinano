import type { InitOptions } from '@hinano/devtools'
import { useEffect } from 'preact/hooks'

/** Props for {@link HinanoDevtools}. Read once, when the first instance mounts. */
export type HinanoDevtoolsProps = Omit<InitOptions, 'agent'>

export function HinanoDevtools(props: HinanoDevtoolsProps): null {
  useEffect(() => {
    let release: (() => void) | undefined
    let cancelled = false
    void import('@hinano/devtools').then((devtools) => {
      if (!cancelled) release = devtools.mount(props)
    })
    return () => {
      cancelled = true
      release?.()
    }
  }, [])
  return null
}
