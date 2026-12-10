import { weakRef } from '@hinano/agent'
import type { WeakReference } from '@hinano/agent'
import { patchMethod } from '@hinano/plugin-kit'
import { timelineOf } from './model'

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
   * start while it is set. `1` restores the original rates, also of animations that have
   * finished or were removed from the document since. Rates that are not positive numbers
   * are ignored.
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

const scrollDriven = (animation: Animation) => timelineOf(animation) !== 'document'

/**
 * Restarts animations from the beginning. Scroll and view driven animations are skipped,
 * since their time follows the scroll position, and so is any animation that throws.
 *
 * @param animations - Animations to restart.
 * @returns How many were restarted.
 *
 * @example
 * replayAnimations(document.getAnimations())
 */
export function replayAnimations(animations: readonly Animation[]): number {
  let count = 0
  for (const animation of animations) {
    if (scrollDriven(animation)) continue
    try {
      animation.currentTime = 0
      animation.play()
      count++
    } catch {}
  }
  return count
}

/**
 * Pauses an animation at a time, for scrubbing.
 *
 * @param animation - The animation to move.
 * @param time - Position in milliseconds.
 * @returns `false` for scroll and view driven animations, which are left alone, and when the
 * animation throws.
 *
 * @example
 * seekAnimation(animation, 250)
 */
export function seekAnimation(animation: Animation, time: number): boolean {
  if (scrollDriven(animation)) return false
  try {
    animation.pause()
    animation.currentTime = time
    return true
  } catch {
    return false
  }
}

/**
 * Changes the duration or delay of a time-based animation, like dragging it in Chrome's
 * Animations panel.
 *
 * @param animation - The animation to change.
 * @param timing - New `duration` (zero or more) or `delay`, in milliseconds.
 * @returns `false` when the values are not valid or the animation cannot be changed, such as
 * scroll and view driven ones.
 *
 * @remarks
 * A CSS animation or transition changed this way ignores later changes to the same CSS
 * timing properties. New runs of it use the CSS values.
 *
 * @example
 * setTiming(animation, { duration: 2000 })
 */
export function setTiming(
  animation: Animation,
  timing: { duration?: number; delay?: number },
): boolean {
  const { duration = 0, delay = 0 } = timing
  if (scrollDriven(animation) || !(duration >= 0) || !Number.isFinite(duration + delay)) {
    return false
  }
  try {
    if (!animation.effect) return false
    animation.effect.updateTiming(timing)
    return true
  } catch {
    return false
  }
}

/** Events that tell a CSS animation or transition has started. */
export const START_EVENTS = ['animationstart', 'transitionrun', 'transitionstart']
const PRUNE_AT = 200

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
  const slowed = new Set<WeakReference<Animation>>()
  const held = new Set<Animation>()
  let seen = new WeakSet<Animation>()
  let rate = 1
  let pausedAll = false
  let unhook: (() => void) | undefined

  const ignored = (animation: Animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target
    return !!target && ignore(target)
  }

  const scale = (animation: Animation) => {
    const applied = scaled.get(animation)
    if ((applied ?? 1) === rate) return
    try {
      animation.playbackRate = (animation.playbackRate / (applied ?? 1)) * rate
    } catch {}
    if (rate === 1) return void scaled.delete(animation)
    if (applied === undefined && slowed.add(weakRef(animation)).size > PRUNE_AT) prune()
    scaled.set(animation, rate)
  }

  // Without WeakRef the refs hold animations strongly, so long-finished ones are let go past a limit.
  const prune = () => {
    slowed.forEach((ref) => {
      const animation = ref.deref()
      const done = animation?.playState === 'finished' || animation?.playState === 'idle'
      if (!animation || (done && !('WeakRef' in globalThis))) slowed.delete(ref)
    })
  }

  // Finished and removed animations are no longer in getAnimations() but can be played again.
  const rescale = () => {
    slowed.forEach((ref) => {
      const animation = ref.deref()
      if (animation) scale(animation)
      if (!animation || rate === 1) slowed.delete(ref)
    })
  }

  const adopt = (animation: Animation) => {
    if (ignored(animation)) return
    scale(animation)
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
    rescale()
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
      if (!(next > 0) || !Number.isFinite(next)) return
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
