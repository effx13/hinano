import { afterEach, describe, expect, it } from 'vitest'
import { createAnimationControl } from '../src/control'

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
    expect(Element.prototype.animate).toBe(plain)
    expect(animations[0]).toMatchObject({ playbackRate: 1, playState: 'running' })
    expect(control.rate()).toBe(1)
    expect(control.paused()).toBe(false)
  })
})
