import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import type { HinanoPlugin } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { MediaPanel } from './panel'
import type { Reveal } from './panel'
import { createMediaRecorder } from './recorder'
import type { MediaRecorderHandle } from './recorder'
import css from './styles.css?inline'

const GROUP = 'hinano-media'
const REVEAL = 'elements.revealObject'

interface Objects {
  register(value: unknown, group: string): string
  release(objectId: string): void
}

function createMediaPlugin(): HinanoPlugin {
  let recorder: MediaRecorderHandle | undefined
  let objects: Objects | undefined

  return definePlugin({
    id: 'media',
    name: 'Media',
    agent: ({ store }) => {
      objects = store
      return {
        names: [],
        handlers: {},
        dispose() {
          if (objects === store) objects = undefined
        },
      }
    },
    setup(context) {
      const own = createMediaRecorder((el) => el.getRootNode() === context.ui.root)
      recorder = own
      return () => {
        own.dispose()
        if (recorder === own) recorder = undefined
      }
    },
    render(container, context) {
      if (!recorder) return undefined
      const handle = recorder
      const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)

      const reveal: Reveal = async (element) => {
        // The command is declared by the Elements plugin, which this package does not depend on.
        const registry = context.commands as unknown as {
          has(id: string): boolean
          execute(id: string, objectId: string): Promise<void>
        }
        if (!registry.has(REVEAL)) throw new Error('The Elements panel is not loaded')
        const objectId = objects?.register(element, GROUP)
        if (!objectId) return
        try {
          await registry.execute(REVEAL, objectId)
        } finally {
          objects?.release(objectId)
        }
      }

      const dispose = render(
        () => <MediaPanel ui={context.ui} recorder={handle} reveal={reveal} />,
        container,
      )
      return () => {
        dispose()
        removeStyle()
      }
    },
  })
}

/**
 * Media panel, like Chrome's: every `<audio>` and `<video>` the page uses, including players
 * in open shadow roots and `new Audio()` players that are not in the page.
 *
 * Selecting a player shows three tabs. Properties has its source, state, buffered and played
 * ranges, resolution, frames, tracks, stream settings and errors, updated twice a second while
 * the panel is visible. Events is a log of its media events. Messages has errors, `play()`
 * calls the browser refused, and how long it waited for data. The toolbar plays, mutes, seeks
 * and changes the speed, and reveals the element in the Elements panel. The page's media
 * session is shown when it is set.
 *
 * @remarks
 * Events are recorded from the moment the plugin loads, up to 500 per player. Earlier events
 * are not known. A player outside the page is noticed when the page calls `play()` on it, and
 * so is one in a shadow root while the panel is closed. Players inside iframes are not listed,
 * nor are players in closed shadow roots until the page calls `play()` on them.
 *
 * While loaded, it wraps `HTMLMediaElement.prototype.play`, `URL.createObjectURL`,
 * `MediaSource.prototype.addSourceBuffer` and `SourceBuffer.prototype.changeType`, and restores
 * them when removed. Codecs are known only for MediaSource players, from what the page passed
 * to `addSourceBuffer`. Bitrates are estimates and need a browser that counts decoded bytes.
 * The decoder is not available to a page. Revealing needs the Elements panel.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { mediaPlugin } from '@hinano/devtools/media'
 *
 * init({ plugins: [mediaPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="media"></script>
 */
export const mediaPlugin = /* @__PURE__ */ createMediaPlugin()

export { createMediaRecorder } from './recorder'
export type { MediaEventEntry, MediaMessage, MediaRecord, MediaRecorderHandle } from './recorder'

export default mediaPlugin
