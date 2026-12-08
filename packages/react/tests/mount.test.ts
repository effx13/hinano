import { createElement, StrictMode } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { HinanoDevtools } from '../src/production'

const host = () => document.querySelector('hinano-devtools')

async function until(check: () => boolean) {
  for (let attempt = 0; attempt < 100 && !check(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

describe('HinanoDevtools', () => {
  it('starts once under Strict Mode and stops after unmount', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(HinanoDevtools, { react: false })))
    })
    await until(() => host() !== null)
    expect(document.querySelectorAll('hinano-devtools')).toHaveLength(1)

    await act(async () => root.unmount())
    await until(() => host() === null)
    expect(host()).toBeNull()
  }, 20_000)
})
