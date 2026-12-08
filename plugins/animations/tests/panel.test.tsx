import { createAgent, createObjectAccess } from '@hinano/agent'
import type { PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAnimationControl } from '../src/control'
import { AnimationsPanel } from '../src/panel'

const doc = document as unknown as { getAnimations?: () => Animation[] }

afterEach(() => {
  vi.useRealTimers()
  delete doc.getAnimations
  document.body.replaceChildren()
})

function fakeAnimation(target: Element, timeline: object | null) {
  return {
    id: 'reveal',
    playState: 'running',
    playbackRate: 1,
    startTime: 0,
    currentTime: timeline ? { value: 30, unit: 'percent' } : 300,
    timeline,
    play: vi.fn<() => void>(),
    pause: vi.fn<() => void>(),
    effect: {
      target,
      pseudoElement: null,
      getComputedTiming: () =>
        timeline
          ? {
              duration: { value: 100, unit: 'percent' },
              activeDuration: { value: 100, unit: 'percent' },
            }
          : { duration: 1000, activeDuration: 1000 },
    },
  }
}

function mount(animations: unknown[]) {
  vi.useFakeTimers()
  doc.getAnimations = () => animations as Animation[]
  const objects = createObjectAccess()
  const agent = createAgent({ domains: [objects.domain] })
  const handed: unknown[] = []
  const send = vi.fn<(method: string, params: Record<string, unknown>) => Promise<unknown>>(
    async (method, params) => {
      if (method !== 'DOM.requestNode') return {}
      handed.push(agent.store.get(params.objectId as string))
      return { nodeId: 7 }
    },
  )
  const execute = vi.fn<(id: string, objectId: string) => Promise<void>>(async (_id, objectId) => {
    handed.push(agent.store.get(objectId))
  })
  const context = {
    session: { send, on: () => () => {} },
    ui: { onVisibilityChange: () => () => {} },
    commands: { has: () => true, execute },
  } as unknown as PluginContext
  const control = createAnimationControl(document, () => false)
  const host = document.createElement('div')
  document.body.append(host)
  const dispose = render(
    () => <AnimationsPanel context={context} control={control} objects={objects} />,
    host,
  )
  return {
    host,
    agent,
    send,
    execute,
    handed,
    cleanup() {
      dispose()
      control.dispose()
      agent.dispose()
    },
  }
}

describe('AnimationsPanel', () => {
  it('disables scrub and replay for scroll-driven animations and says why', () => {
    const target = document.createElement('section')
    document.body.append(target)
    const scroll = fakeAnimation(target, { axis: 'block', source: document.documentElement })
    const { host, cleanup } = mount([scroll])

    const group = host.querySelector<HTMLButtonElement>('.anim-group-head button')!
    expect(group.disabled).toBe(true)
    expect(group.getAttribute('aria-label')).toMatch(/cannot be replayed/)

    host.querySelector<HTMLButtonElement>('.anim-main')!.click()
    const replay = [...host.querySelectorAll<HTMLButtonElement>('.anim-actions button')].find(
      (button) => button.textContent === 'Replay',
    )!
    const range = host.querySelector<HTMLInputElement>('.anim-scrub input')!
    const note = host.querySelector('#anim-scroll-note')!
    expect(replay.disabled).toBe(true)
    expect(range.disabled).toBe(true)
    expect(note.textContent).toMatch(/scroll/i)
    expect(replay.getAttribute('aria-describedby')).toBe(note.id)
    expect(range.getAttribute('aria-describedby')).toBe(note.id)
    expect(range.getAttribute('aria-valuetext')).toBe('30%')
    expect(scroll.play).not.toHaveBeenCalled()
    cleanup()
  })

  it('scrubs and replays document animations', () => {
    const target = document.createElement('section')
    document.body.append(target)
    const plain = fakeAnimation(target, null)
    const { host, cleanup } = mount([plain])

    host.querySelector<HTMLButtonElement>('.anim-main')!.click()
    expect(host.querySelector('#anim-scroll-note')).toBeNull()
    const range = host.querySelector<HTMLInputElement>('.anim-scrub input')!
    expect(range.disabled).toBe(false)
    range.value = '120'
    range.dispatchEvent(new Event('input'))
    expect(plain.pause).toHaveBeenCalledTimes(1)
    expect(plain.currentTime).toBe(120)

    host.querySelector<HTMLButtonElement>('.anim-group-head button')!.click()
    expect(plain.currentTime).toBe(0)
    expect(plain.play).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('hands the target to Elements through the object store, not a page global', async () => {
    const target = document.createElement('section')
    document.body.append(target)
    const { host, agent, send, execute, handed, cleanup } = mount([fakeAnimation(target, null)])
    const defined: PropertyKey[] = []
    const spy = vi.spyOn(Object, 'defineProperty')
    const before = Object.getOwnPropertyNames(globalThis)

    host.querySelector<HTMLButtonElement>('.anim-target')!.click()
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    const [command, objectId] = execute.mock.calls[0]!
    expect(command).toBe('elements.revealObject')
    expect(handed).toEqual([target])
    expect(agent.store.has(objectId)).toBe(false)

    host.querySelector<HTMLButtonElement>('.anim-main')!.click()
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith('Overlay.highlightNode', { nodeId: 7 }),
    )
    expect(handed).toEqual([target, target])
    expect(send.mock.calls.some(([method]) => method === 'Runtime.evaluate')).toBe(false)

    spy.mock.calls.forEach(([object, key]) => object === globalThis && defined.push(key))
    spy.mockRestore()
    expect(defined).toEqual([])
    expect(Object.getOwnPropertyNames(globalThis)).toEqual(before)
    cleanup()
  })
})
