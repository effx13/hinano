import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAnimationControl, replayAnimations, seekAnimation } from '../src/control'

class FakeAnimation {
  playbackRate = 1
  playState: AnimationPlayState = 'running'
  effect: { target: Element }
  constructor(target: Element) {
    this.effect = { target }
  }
  pause() {
    this.playState = 'paused'
  }
  play() {
    this.playState = 'running'
  }
}

function setup(ignoreOwn = false) {
  const page = document.createElement('div')
  const own = document.createElement('div')
  const animations = [new FakeAnimation(page), new FakeAnimation(own)]
  const doc = {
    getAnimations: () => animations as unknown as Animation[],
    addEventListener: document.addEventListener.bind(document),
    removeEventListener: document.removeEventListener.bind(document),
    defaultView: window,
  } as unknown as Document
  const control = createAnimationControl(doc, (target) => ignoreOwn && target === own)
  return { control, animations, page }
}

const original = Element.prototype.animate

afterEach(() => {
  Element.prototype.animate = original
})

describe('createAnimationControl', () => {
  it('lists animations except ignored targets', () => {
    const { control, animations } = setup(true)
    expect(control.list()).toEqual([animations[0]])
  })

  it('scales playback rates and restores them', () => {
    const { control, animations } = setup()
    animations[1]!.playbackRate = -2
    control.setRate(0.25)
    expect(animations.map((item) => item.playbackRate)).toEqual([0.25, -0.5])
    control.setRate(0.1)
    expect(animations[0]!.playbackRate).toBeCloseTo(0.1)
    control.setRate(1)
    expect(animations.map((item) => item.playbackRate)).toEqual([1, -2])
  })

  it('leaves ignored animations alone', () => {
    const { control, animations } = setup(true)
    control.setRate(0.1)
    control.pauseAll()
    expect(animations[1]).toMatchObject({ playbackRate: 1, playState: 'running' })
  })

  it('pauses each running animation once and resumes only those', () => {
    const { control, animations } = setup()
    animations[1]!.playState = 'paused'
    control.pauseAll()
    expect(animations[0]!.playState).toBe('paused')
    animations[0]!.play()
    control.list()
    expect(animations[0]!.playState).toBe('running')
    animations[0]!.pause()
    control.resumeAll()
    expect(animations.map((item) => item.playState)).toEqual(['running', 'paused'])
  })

  it('wraps element.animate only while needed and restores on dispose', () => {
    const { control, animations } = setup()
    const made = new FakeAnimation(document.body)
    Element.prototype.animate = () => made as unknown as Animation
    const plain = Element.prototype.animate
    control.setRate(0.25)
    expect(Element.prototype.animate).not.toBe(plain)
    document.body.animate([], 100)
    expect(made.playbackRate).toBe(0.25)
    control.pauseAll()
    control.dispose()
    expect(made.playbackRate).toBe(1)
    expect(Element.prototype.animate).toBe(plain)
    expect(animations[0]).toMatchObject({ playbackRate: 1, playState: 'running' })
    expect(control.rate()).toBe(1)
    expect(control.paused()).toBe(false)
  })

  it('restores the rate of animations that left the document', () => {
    const { control, animations } = setup()
    const [first, second] = animations as [FakeAnimation, FakeAnimation]
    second.playbackRate = 2
    control.setRate(0.25)
    animations.length = 0
    control.setRate(0.1)
    expect(first.playbackRate).toBeCloseTo(0.1)
    expect(second.playbackRate).toBeCloseTo(0.2)
    control.setRate(1)
    expect([first.playbackRate, second.playbackRate]).toEqual([1, 2])

    control.setRate(0.25)
    expect(first.playbackRate).toBe(1)
    animations.push(first)
    control.setRate(0.1)
    animations.length = 0
    control.dispose()
    expect(first.playbackRate).toBeCloseTo(1)
  })

  it('ignores rates that are not positive numbers', () => {
    const { control, animations } = setup()
    control.setRate(0)
    control.setRate(Number.NaN)
    control.setRate(-1)
    expect(control.rate()).toBe(1)
    expect(animations[0]!.playbackRate).toBe(1)
  })
})

describe('replay and scrub', () => {
  const animation = (extra: Record<string, unknown> = {}) => {
    const item = {
      currentTime: 500 as number | null,
      playState: 'finished',
      play: vi.fn<() => void>(),
      pause: vi.fn<() => void>(),
      ...extra,
    }
    return item as typeof item & Animation
  }

  it('skips scroll-driven animations and those that throw', () => {
    const plain = animation()
    const scroll = animation({ timeline: { axis: 'block' } })
    const broken = animation({
      play: () => {
        throw new DOMException('no', 'NotSupportedError')
      },
    })
    const last = animation()
    expect(replayAnimations([plain, scroll, broken, last])).toBe(2)
    expect(plain.currentTime).toBe(0)
    expect(plain.play).toHaveBeenCalledTimes(1)
    expect(scroll.currentTime).toBe(500)
    expect(scroll.play).not.toHaveBeenCalled()
    expect(last.play).toHaveBeenCalledTimes(1)
  })

  it('seeks document animations only', () => {
    const plain = animation()
    expect(seekAnimation(plain, 120)).toBe(true)
    expect(plain.pause).toHaveBeenCalledTimes(1)
    expect(plain.currentTime).toBe(120)

    const view = animation({ timeline: { axis: 'inline', subject: document.body } })
    expect(seekAnimation(view, 120)).toBe(false)
    expect(view.pause).not.toHaveBeenCalled()
    expect(view.currentTime).toBe(500)

    const throwing = animation()
    Object.defineProperty(throwing, 'currentTime', {
      set() {
        throw new TypeError('percent expected')
      },
    })
    expect(seekAnimation(throwing, 1)).toBe(false)
  })
})
