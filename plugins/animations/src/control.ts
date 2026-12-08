import { patchMethod } from '@hinano/plugin-kit'

/** Global controls over the page's animations, made by {@link createAnimationControl}. */
export interface AnimationControl {
  /**
   * The document's current animations, minus ignored ones. Any of them not yet slowed down
   * or paused to match the current settings are adjusted on the way.
   */
  list(): Animation[]
  /** The playback rate applied to every animation, `1` for normal speed. */
  rate(): number
  /**
   * Multiplies every animation's own playback rate by `rate`, including animations that
   * start while it is set. `1` restores the original rates.
   */
  setRate(rate: number): void
  /** Whether {@link AnimationControl.pauseAll} is in effect. */
  paused(): boolean
  /** Pauses every running animation, and each one that starts until resumed. */
  pauseAll(): void
  /** Resumes the animations that {@link AnimationControl.pauseAll} paused. */
  resumeAll(): void
  /** Restores the original playback rates, resumes paused animations and removes listeners. */
  dispose(): void
}

const START_EVENTS = ['animationstart', 'transitionrun', 'transitionstart']

/**
 * Creates the pause-all and playback-rate controls for a document.
 *
 * While a rate other than `1` or pause-all is set, it listens for `animationstart` and
 * `transitionrun` in the capture phase and wraps `Element.prototype.animate`, so new
 * animations are adjusted as soon as they start. Nothing is installed at normal speed.
 *
 * @param doc - The document whose animations to control.
 * @param ignore - Returns `true` for targets to leave alone, such as hinano's own UI.
 */
export function createAnimationControl(
  doc: Document,
  ignore: (target: Element) => boolean,
): AnimationControl {
  const scaled = new WeakMap<Animation, number>()
  const held = new Set<Animation>()
  let seen = new WeakSet<Animation>()
  let rate = 1
  let pausedAll = false
  let unhook: (() => void) | undefined

  const ignored = (animation: Animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target
    return !!target && ignore(target)
  }

  const adopt = (animation: Animation) => {
    if (ignored(animation)) return
    const applied = scaled.get(animation) ?? 1
    if (applied !== rate) {
      animation.playbackRate = (animation.playbackRate / applied) * rate
      scaled.set(animation, rate)
    }
    if (!pausedAll || seen.has(animation)) return
    seen.add(animation)
    if (animation.playState === 'running') {
      animation.pause()
      held.add(animation)
    }
  }

  const list = () => {
    const all = typeof doc.getAnimations === 'function' ? doc.getAnimations() : []
    const kept = all.filter((animation) => !ignored(animation))
    kept.forEach(adopt)
    return kept
  }

  const onStart = (event: Event) => {
    const target = event.composedPath()[0] as Element | undefined
    if (typeof target?.getAnimations === 'function') target.getAnimations().forEach(adopt)
  }

  const hook = () => {
    const proto = (doc.defaultView ?? window).Element.prototype
    START_EVENTS.forEach((type) => doc.addEventListener(type, onStart, true))
    const unpatch =
      typeof proto.animate === 'function'
        ? patchMethod(
            proto,
            'animate',
            (original) =>
              function (this: Element, ...args: Parameters<Element['animate']>) {
                const animation = original.apply(this, args)
                adopt(animation)
                return animation
              },
          )
        : undefined
    return () => {
      START_EVENTS.forEach((type) => doc.removeEventListener(type, onStart, true))
      unpatch?.()
    }
  }

  const sync = () => {
    list()
    const needed = rate !== 1 || pausedAll
    if (needed && !unhook) unhook = hook()
    else if (!needed && unhook) {
      unhook()
      unhook = undefined
    }
  }

  const resumeAll = () => {
    pausedAll = false
    held.forEach((animation) => {
      if (animation.playState === 'paused') animation.play()
    })
    held.clear()
    sync()
  }

  return {
    list,
    rate: () => rate,
    setRate(next) {
      rate = next
      sync()
    },
    paused: () => pausedAll,
    pauseAll() {
      seen = new WeakSet()
      pausedAll = true
      sync()
    },
    resumeAll,
    dispose() {
      rate = 1
      resumeAll()
    },
  }
}
