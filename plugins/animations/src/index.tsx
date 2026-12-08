import { createObjectAccess } from '@hinano/agent'
import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createAnimationControl } from './control'
import { isInside } from './model'
import { AnimationsPanel } from './panel'
import css from './styles.css?inline'

const objects = /* @__PURE__ */ createObjectAccess()

/**
 * Animations panel, like Chrome's: every CSS animation, CSS transition and Web Animation on
 * the page from `document.getAnimations()`, grouped by when they started, with each one's
 * target, timing, easing, play state and progress.
 *
 * Pause or resume all animations, slow them all to 25% or 10% (animations that start while
 * a slower rate is set are slowed too), scrub the selected one, and replay one or a whole
 * group. Tapping a target reveals it in the Elements panel, and selecting a row highlights
 * the target on the page. The list refreshes five times a second while the panel is visible
 * and keeps finished animations, dimmed, until cleared.
 *
 * @remarks
 * Slowing down multiplies each animation's own playback rate. Removing the plugin restores
 * the original rates and resumes what "Pause all" paused. A slower rate also wraps
 * `Element.prototype.animate` while it is set. Revealing and highlighting need the Elements
 * panel. Animations on a `ScrollTimeline` or `ViewTimeline` are listed with their progress
 * in percent, and cannot be scrubbed or replayed, since scrolling sets their time.
 *
 * Needs `document.getAnimations()`: Chrome 84, Firefox 75, Safari 13.1 (iOS 13.4). The panel
 * says so in older browsers.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { animationsPlugin } from '@hinano/plugin-animations'
 *
 * init({ plugins: [animationsPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="animations"></script>
 */
export const animationsPlugin = definePlugin({
  id: 'animations',
  name: 'Animations',
  agent: objects.domain,
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const control = createAnimationControl(document, (target) => isInside(target, context.ui.root))
    const dispose = render(
      () => <AnimationsPanel context={context} control={control} objects={objects} />,
      container,
    )
    return () => {
      dispose()
      control.dispose()
      removeStyle()
    }
  },
})

export { createAnimationControl, replayAnimations, seekAnimation } from './control'
export type { AnimationControl } from './control'
export {
  describe,
  formatMs,
  formatTime,
  groupByStart,
  isInside,
  merge,
  selectorOf,
  timelineOf,
} from './model'
export type { AnimationGroup, AnimationInfo, AnimationKind, TimelineKind } from './model'

export default animationsPlugin
