import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { createRecorder } from './controller'
import type { Recorder } from './controller'
import { RecorderPanel } from './panel'
import css from './styles.css?inline'

let recorder: Recorder | undefined

/**
 * Recorder panel, like the one in Chrome DevTools: records what you do on the page, replays it
 * and exports it.
 *
 * - Records clicks and taps, typing (one step per field), Enter, Escape, Tab and arrow keys,
 *   scrolling, navigations and the viewport. hinano closes while recording and shows a small
 *   stop button, neither of which is recorded.
 * - Every step keeps several selectors, tried in order on replay: ARIA role and name, test id,
 *   id or a CSS path, and text. Elements in open shadow roots are supported.
 * - Replays with pointer, touch, mouse, keyboard and input events, waits for each element, and
 *   says which step failed and why.
 * - Imports recordings of Chrome's Recorder, and exports that format, a Playwright test or a
 *   Puppeteer script.
 *
 * Recordings are saved in `localStorage` under `hinano:plugin:recorder:`.
 *
 * @remarks
 * Passwords, one-time codes and card fields are never recorded. A replay asks for them, or
 * leaves the step out.
 *
 * Recording and replay go on after a page load on the same origin when the plugin loads with
 * the page: passed to `init`, named in `data-plugins`, or with Load automatically ticked.
 * Values entered for masked steps are kept in memory only, so a replay asks for them again
 * after a page load.
 *
 * A replay's events are made by script, so browsers refuse what needs a real user: file
 * pickers, permission prompts, pop-ups, fullscreen, and playing media with sound. They don't
 * set `:hover` either. Frames, closed shadow roots, dragging, long presses and scrolling
 * inside shadow roots are not recorded.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { recorderPlugin } from '@hinano/devtools/recorder'
 *
 * init({ plugins: [recorderPlugin] })
 */
export const recorderPlugin = definePlugin({
  id: 'recorder',
  name: 'Recorder',
  setup(context) {
    const created = createRecorder(window, context)
    recorder = created
    return () => {
      created.dispose()
      if (recorder === created) recorder = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(
      () => <RecorderPanel context={context} recorder={recorder!} />,
      container,
    )
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export default recorderPlugin
