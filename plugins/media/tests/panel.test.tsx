import { render } from 'solid-js/web'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MediaPanel } from '../src/panel'
import { createMediaRecorder } from '../src/recorder'

beforeEach(() => void vi.useFakeTimers())

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

function mount() {
  const recorder = createMediaRecorder()
  let visibility: ((active: boolean) => void) | undefined
  const reveal = vi.fn<(element: Element) => Promise<void>>(async () => {})
  const host = document.createElement('div')
  document.body.append(host)
  const dispose = render(
    () => (
      <MediaPanel
        ui={{
          onVisibilityChange: (listener) => {
            visibility = listener
            return () => {}
          },
        }}
        recorder={recorder}
        reveal={reveal}
      />
    ),
    host,
  )
  return {
    host,
    reveal,
    show: (active: boolean) => visibility?.(active),
    tab: (name: string) =>
      [...host.querySelectorAll<HTMLElement>('.subtab')]
        .find((el) => el.textContent === name)!
        .click(),
    cleanup() {
      dispose()
      recorder.dispose()
    },
  }
}

it('lists players as they appear, but only while visible', () => {
  const { host, show, cleanup } = mount()
  expect(host.textContent).toContain('No players')

  show(false)
  document.body.append(document.createElement('audio'))
  vi.advanceTimersByTime(2000)
  expect(host.querySelectorAll('.media-row')).toHaveLength(0)

  show(true)
  expect(host.querySelectorAll('.media-row')).toHaveLength(1)
  document.body.append(document.createElement('video'))
  vi.advanceTimersByTime(600)
  expect(host.querySelectorAll('.media-row')).toHaveLength(2)

  cleanup()
  expect(vi.getTimerCount()).toBe(0)
})

it('filters events and hides frequent ones', () => {
  const el = document.body.appendChild(document.createElement('audio'))
  const { host, tab, cleanup } = mount()
  for (const type of ['play', 'timeupdate', 'pause']) el.dispatchEvent(new Event(type))
  vi.advanceTimersByTime(600)
  tab('Events')
  const shown = () => [...host.querySelectorAll('.media-entry')].map((row) => row.textContent)
  expect(shown()).toHaveLength(2)
  expect(shown()[0]).toContain('pause')

  const frequent = host.querySelector<HTMLInputElement>('input[type=checkbox]')!
  frequent.click()
  expect(shown()).toHaveLength(3)

  const filter = host.querySelector<HTMLInputElement>('input[type=search]')!
  filter.value = 'nothing'
  filter.dispatchEvent(new Event('input'))
  expect(host.textContent).toContain('The filter hides every event.')
  cleanup()
})

it('mutes, reveals and shows why an action failed', async () => {
  const el = document.body.appendChild(document.createElement('audio'))
  const { host, reveal, cleanup } = mount()
  const button = (label: string) => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!
  button('Mute').click()
  expect(el.muted).toBe(true)
  expect(button('Mute').getAttribute('aria-pressed')).toBe('true')

  reveal.mockRejectedValue(new Error('The Elements panel is not loaded'))
  button('Reveal in Elements').click()
  expect(reveal).toHaveBeenCalledWith(el)
  await vi.advanceTimersByTimeAsync(0)
  expect(host.querySelector('.media-status')!.textContent).toBe('The Elements panel is not loaded')
  cleanup()
})
