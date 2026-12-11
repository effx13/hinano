import type { InitOptions } from '@hinano/devtools'
import { useEffect } from 'react'

/** Props for {@link HinanoDevtools}. Read once, when the first instance mounts. */
export interface HinanoDevtoolsProps extends Omit<InitOptions, 'agent'> {
  /**
   * Adds the React tab (component tree, props, hooks and profiler). It needs the React
   * DevTools hook to exist before `react-dom` loads: add `@hinano/bundler-plugin`, or import
   * `@hinano/react/hook` as the very first line of your entry file. Without that the tab
   * explains how to enable it.
   *
   * @default true
   */
  react?: boolean
}

/**
 * Starts hinano when it mounts and stops it when the last mounted instance unmounts.
 * Renders nothing itself; the devtools live in their own element, appended to `<html>` by
 * default.
 *
 * The devtools code is loaded with dynamic `import()`, so it is a separate chunk that the
 * app's first render never waits for.
 */
export function HinanoDevtools(props: HinanoDevtoolsProps): null {
  useEffect(() => {
    let release: (() => void) | undefined
    let cancelled = false
    const { react = true, plugins = [], ...options } = props

    void Promise.all([
      import('@hinano/devtools'),
      react ? import('@hinano/devtools/react').then((module) => [module.reactPlugin]) : [],
    ]).then(([devtools, extra]) => {
      if (!cancelled) release = devtools.mount({ ...options, plugins: [...extra, ...plugins] })
    })

    return () => {
      cancelled = true
      release?.()
    }
  }, [])

  return null
}
