import type { InitOptions } from '@noah/devtools'
import { useEffect } from 'preact/hooks'

/** Props for {@link NoahDevtools}. Read once, when the first instance mounts. */
export type NoahDevtoolsProps = Omit<InitOptions, 'agent'>

export function NoahDevtools(props: NoahDevtoolsProps): null {
  useEffect(() => {
    let release: (() => void) | undefined
    let cancelled = false
    void import('@noah/devtools').then((devtools) => {
      if (!cancelled) release = devtools.mount(props)
    })
    return () => {
      cancelled = true
      release?.()
    }
  }, [])
  return null
}
