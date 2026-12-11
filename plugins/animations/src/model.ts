/**
 * What kind of animation an `Animation` object is: a CSS `@keyframes` animation, a CSS
 * transition, or one made with the Web Animations API (`element.animate()` or
 * `new Animation()`).
 */
export type AnimationKind = 'css-animation' | 'css-transition' | 'web'

/**
 * What moves an animation forward: the document's clock, the scroll position of a scroller
 * (`ScrollTimeline`) or the visibility of an element in one (`ViewTimeline`).
 */
export type TimelineKind = 'document' | 'scroll' | 'view'

/** A snapshot of one animation's identity, timing and state, as shown in a row. */
export interface AnimationInfo {
  kind: AnimationKind
  /** `animationName`, `transitionProperty`, or the Web Animation's `id` (may be empty). */
  name: string
  /** The animated element, when the effect has one. */
  target?: Element
  /** Pseudo-element such as `::before`, when the effect animates one. */
  pseudo?: string
  /**
   * Timeline kind. Animations without a timeline count as `document`. Scroll and view
   * driven animations cannot be scrubbed or replayed, since scrolling sets their time.
   */
  timeline: TimelineKind
  /**
   * Unit of `duration`, `time` and `end`: milliseconds, or percent of the scroll range for
   * scroll and view driven animations.
   */
  unit: 'ms' | 'percent'
  /** Length of one iteration, in `unit`. */
  duration: number
  delay: number
  endDelay: number
  /** Iteration count, `Infinity` for `infinite`. */
  iterations: number
  /**
   * Easing of the whole effect, or of the first keyframe for CSS animations, which is where
   * `animation-timing-function` ends up.
   */
  easing: string
  direction: string
  fill: string
  playState: string
  playbackRate: number
  /**
   * Position on the scrub range, in `unit`: the current time, folded into the first
   * iteration for infinite animations. `0` while the animation has no current time.
   */
  time: number
  /** End of the scrub range, in `unit`: delay plus active duration, or one iteration. */
  end: number
  /** `time / end`, between `0` and `1`. */
  progress: number
}

interface NumericValue {
  value?: unknown
  unit?: string
  to?(unit: string): { value: number }
}

// Times are numbers in milliseconds, or CSSNumericValue (percent) on scroll-driven animations.
function ms(input: unknown): number | undefined {
  if (typeof input === 'number') return input
  const numeric = input as NumericValue | null
  if (typeof numeric !== 'object' || !numeric) return undefined
  if (typeof numeric.value === 'number') {
    return numeric.unit === 's' ? numeric.value * 1000 : numeric.value
  }
  for (const unit of ['percent', 'ms']) {
    try {
      return numeric.to!(unit).value
    } catch {}
  }
  return undefined
}

/**
 * Tells which kind of timeline drives an animation, without relying on `ScrollTimeline`
 * existing in the browser.
 *
 * @param animation - Any animation.
 * @returns `scroll` or `view` for scroll-driven animations, `document` for all others,
 * including animations without a timeline.
 */
export function timelineOf(animation: Animation): TimelineKind {
  const timeline = animation.timeline as object | null | undefined
  if (!timeline || !('axis' in timeline)) return 'document'
  return 'subject' in timeline ? 'view' : 'scroll'
}

const easings = new WeakMap<object, string>()

function keyframeEasing(effect: KeyframeEffect | null): string | undefined {
  if (typeof effect?.getKeyframes !== 'function') return undefined
  if (!easings.has(effect)) easings.set(effect, effect.getKeyframes()[0]?.easing ?? 'linear')
  return easings.get(effect)
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Reads the kind, name, target and timing of an animation without changing it.
 *
 * @param animation - Any animation, such as one from `document.getAnimations()`.
 * @returns A plain snapshot. Read it again to follow a running animation.
 *
 * @example
 * document.getAnimations().map(describe).filter((info) => info.kind === 'css-transition')
 */
export function describe(animation: Animation): AnimationInfo {
  const effect = animation.effect as KeyframeEffect | null
  const timing: ComputedEffectTiming = effect?.getComputedTiming() ?? {}
  const css = animation as Partial<CSSAnimation & CSSTransition>
  const duration = ms(timing.duration) ?? 0
  const delay = ms(timing.delay) ?? 0
  const timeline = timelineOf(animation)
  const iterations = timing.iterations ?? 1
  const active = ms(timing.activeDuration) ?? duration * iterations
  const finite = Number.isFinite(active)
  const end = delay + (finite ? active : duration)
  const current = ms(animation.currentTime)
  let time = current ?? 0
  if (!finite && time > delay && duration > 0) time = delay + ((time - delay) % duration)
  const kind: AnimationKind =
    typeof css.animationName === 'string'
      ? 'css-animation'
      : typeof css.transitionProperty === 'string'
        ? 'css-transition'
        : 'web'
  return {
    kind,
    name: css.animationName ?? css.transitionProperty ?? animation.id,
    target: effect?.target ?? undefined,
    pseudo: effect?.pseudoElement ?? undefined,
    timeline,
    unit: timeline === 'document' ? 'ms' : 'percent',
    duration,
    delay,
    endDelay: ms(timing.endDelay) ?? 0,
    iterations,
    easing:
      (kind === 'css-animation' ? keyframeEasing(effect) : undefined) ?? timing.easing ?? 'linear',
    direction: timing.direction ?? 'normal',
    fill: timing.fill ?? 'auto',
    playState: animation.playState,
    playbackRate: animation.playbackRate,
    time,
    end,
    progress: end > 0 ? clamp(time / end) : animation.playState === 'finished' ? 1 : 0,
  }
}

/**
 * A short CSS selector for an element, for labels: the tag name with its id, or with up to
 * two class names, and the pseudo-element if given. It does not have to be unique.
 *
 * @param element - The element to name.
 * @param pseudo - A pseudo-element such as `::after`.
 * @returns Text such as `div#hero`, `button.primary.large` or `li.item::before`.
 */
export function selectorOf(element: Element, pseudo?: string | null): string {
  let text = element.localName
  if (element.id) text += `#${element.id}`
  else
    for (const name of Array.from(element.classList).slice(0, 2)) {
      text += `.${name}`
    }
  return pseudo ? text + pseudo : text
}

/**
 * Whether a node is inside `root`, looking through the shadow roots it is nested in. Used to
 * leave hinano's own UI out of the list.
 *
 * @param node - The node to check.
 * @param root - A shadow root or document.
 */
export function isInside(node: Node, root: Node): boolean {
  for (let current: Node | undefined = node; current;) {
    const top: Node = current.getRootNode()
    if (top === root) return true
    current = (top as ShadowRoot).host
  }
  return false
}

/**
 * Formats a time in milliseconds for display.
 *
 * @returns `∞` for infinity, `250ms` below a second, `1.5s` from a second up.
 */
export function formatMs(value: number): string {
  if (!Number.isFinite(value)) return '∞'
  if (Math.abs(value) < 1000) return `${Math.round(value)}ms`
  return `${Number((value / 1000).toFixed(2))}s`
}

/**
 * Formats a duration or position of an animation in its own unit.
 *
 * @param value - The number to format.
 * @param unit - `AnimationInfo.unit` of the animation it belongs to.
 * @returns {@link formatMs} for milliseconds, or text such as `42%`.
 */
export function formatTime(value: number, unit: AnimationInfo['unit']): string {
  if (unit === 'ms') return formatMs(value)
  return Number.isFinite(value) ? `${Number(value.toFixed(1))}%` : '∞'
}

/** Animations that started together, as listed under one heading. */
export interface AnimationGroup<T> {
  /** Start time of the group's first member, in the units `startOf` returns. */
  start: number
  items: T[]
}

/**
 * Groups items whose start times are within `tolerance` of the previous item's, like the
 * groups in Chrome's Animations panel.
 *
 * @param items - Items in any order.
 * @param startOf - Reads an item's start time. Keep it stable, such as the time the item was
 * first seen, so pausing or changing the playback rate does not regroup.
 * @param tolerance - Largest gap within a group, in the units of `startOf`. Defaults to `50`.
 * @param previous - The last result. Groups whose start and items are unchanged are reused
 * from it, so a keyed list keeps their elements.
 * @returns Newest group first; items keep their order within a group.
 */
export function groupByStart<T>(
  items: readonly T[],
  startOf: (item: T) => number,
  tolerance = 50,
  previous: readonly AnimationGroup<T>[] = [],
): AnimationGroup<T>[] {
  const sorted = items
    .map((item, index) => ({ item, index, start: startOf(item) }))
    .sort((a, b) => a.start - b.start || a.index - b.index)
  const groups: AnimationGroup<T>[] = []
  let last: number | undefined
  for (const { item, start } of sorted) {
    if (last === undefined || start - last > tolerance) groups.push({ start, items: [] })
    groups[groups.length - 1]!.items.push(item)
    last = start
  }
  return groups.reverse().map((group) => {
    const same = previous.find(
      (old) =>
        old.start === group.start &&
        old.items.length === group.items.length &&
        old.items.every((item, index) => item === group.items[index]),
    )
    return same ?? group
  })
}

/**
 * Adds items not seen before to the end of `known`, keeping at most `limit` (the newest).
 *
 * @returns `known` itself when nothing was added, otherwise a new array.
 */
export function merge<T>(known: readonly T[], current: readonly T[], limit = 200): readonly T[] {
  const seen = new Set(known)
  const added = current.filter((item) => !seen.has(item))
  if (!added.length) return known
  const next = known.concat(added)
  return next.length > limit ? next.slice(next.length - limit) : next
}

/** One keyframe of an animation, as {@link keyframesOf} returns it. */
export interface KeyframeInfo {
  /** Position in the iteration, from `0` to `1`. */
  offset: number
  /** Easing from this keyframe to the next. */
  easing: string
  /** CSS property names and values. */
  properties: Array<[name: string, value: string]>
}

const NOT_PROPERTIES = new Set(['offset', 'computedOffset', 'easing', 'composite'])

function propertyName(key: string): string {
  if (key.startsWith('--')) return key
  if (key === 'cssOffset' || key === 'cssFloat') return key.slice(3).toLowerCase()
  const name = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
  return /^(?:webkit|moz|ms)-/.test(name) ? `-${name}` : name
}

/**
 * Reads the keyframes of an animation.
 *
 * @param animation - Any animation.
 * @returns Its keyframes in order, or an empty list for effects without any.
 *
 * @example
 * keyframesOf(document.getAnimations()[0])[0].properties // [['opacity', '0']]
 */
export function keyframesOf(animation: Animation): KeyframeInfo[] {
  const effect = animation.effect as KeyframeEffect | null
  if (typeof effect?.getKeyframes !== 'function') return []
  return effect.getKeyframes().map((frame) => ({
    offset: frame.computedOffset,
    easing: frame.easing,
    properties: Object.keys(frame)
      .filter((key) => !NOT_PROPERTIES.has(key) && frame[key] != null)
      .map((key) => [propertyName(key), String(frame[key])]),
  }))
}

/**
 * How long a group of animations takes, for drawing them on one scale. Infinite animations
 * count for three iterations, as in Chrome.
 *
 * @param infos - Snapshots of the group. Scroll and view driven animations are skipped.
 * @returns Milliseconds, `0` for none.
 */
export function groupEnd(infos: readonly AnimationInfo[]): number {
  return Math.max(
    0,
    ...infos
      .filter((info) => info.timeline === 'document')
      .map((info) =>
        Number.isFinite(info.iterations) ? info.end : info.delay + info.duration * 3,
      ),
  )
}

/** Where an animation lies on its group's time scale, in fractions of the whole. */
export interface AnimationSpan {
  left: number
  width: number
  /** How far it has got, `0` to `1`, in the current iteration for infinite animations. */
  progress: number
}

/**
 * Places an animation on the time scale of its group.
 *
 * @param info - The animation.
 * @param total - Length of the scale from {@link groupEnd}.
 * @returns Its span. Scroll and view driven animations fill the whole scale.
 */
export function spanOf(info: AnimationInfo, total: number): AnimationSpan {
  if (info.timeline !== 'document' || !(total > 0)) {
    return { left: 0, width: 1, progress: info.progress }
  }
  const end = Number.isFinite(info.iterations) ? info.end : total
  const left = clamp(info.delay / total)
  const active = info.end - info.delay
  return {
    left,
    width: clamp(end / total) - left,
    progress: active > 0 ? clamp((info.time - info.delay) / active) : info.progress,
  }
}

/**
 * Drops groups that a newer one repeats, such as a hover transition that ran again, like
 * Chrome's Animations panel. Groups with an animation that still runs are kept.
 *
 * @param groups - Groups, newest first.
 * @param keyOf - Names what an animation animates, such as its element and property.
 * @param isLive - Whether an animation still runs or affects the page.
 * @returns The groups left, in the same order.
 */
export function dropRepeats<T>(
  groups: readonly AnimationGroup<T>[],
  keyOf: (item: T) => string,
  isLive: (item: T) => boolean,
): AnimationGroup<T>[] {
  const seen = new Set<string>()
  return groups.filter(({ items }) => {
    const key = items.map(keyOf).sort().join('\n')
    const repeated = seen.has(key)
    seen.add(key)
    return !repeated || items.some(isLive)
  })
}
