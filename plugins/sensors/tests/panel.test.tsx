import type { PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSensors } from '../src/controller'
import { SensorsPanel } from '../src/panel'

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
  localStorage.clear()
})

function localTime() {
  const terms = [...document.querySelectorAll('dt')]
  return terms.find((term) => term.textContent === 'Local time')!.nextElementSibling!.textContent
}

describe('SensorsPanel', () => {
  it('keeps the local time current while visible and stops the clock when hidden', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 1, 10, 0, 0))
    let visibility: ((visible: boolean) => void) | undefined
    const context = {
      ui: {
        isActive: () => true,
        onVisibilityChange(listener: (visible: boolean) => void) {
          visibility = listener
          return () => {}
        },
      },
    } as unknown as PluginContext
    const sensors = createSensors(window)
    const dispose = render(
      () => <SensorsPanel sensors={sensors} context={context} />,
      document.body,
    )

    const first = localTime()
    expect(first).toBe(new Date(2026, 0, 1, 10, 0, 0).toLocaleString())
    vi.advanceTimersByTime(3000)
    expect(localTime()).toBe(new Date(2026, 0, 1, 10, 0, 3).toLocaleString())

    visibility!(false)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(localTime()).toBe(new Date(2026, 0, 1, 10, 0, 3).toLocaleString())

    visibility!(true)
    expect(localTime()).toBe(new Date(2026, 0, 1, 10, 0, 8).toLocaleString())
    expect(vi.getTimerCount()).toBe(1)

    dispose()
    sensors.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
