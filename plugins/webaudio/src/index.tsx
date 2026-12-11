import { definePlugin, injectStyle } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { WebAudioPanel } from './panel'
import css from './styles.css?inline'
import { createAudioTracker } from './tracker'
import type { AudioTracker, AudioWindow } from './tracker'

let tracker: AudioTracker | undefined

/**
 * WebAudio panel, like Chrome's: every `AudioContext` and `OfflineAudioContext` on the page
 * with its state, clock, sample rate, latency and channels, and its graph of nodes,
 * connections and live `AudioParam` values.
 *
 * A context that makes no sound says why: blocked until the user taps, interrupted by iOS,
 * suspended by the page, or running with a clock that stands still. Each can be resumed or
 * suspended from its row. An optional meter draws the waveform, peak and RMS level of what
 * reaches the speakers, through an `AnalyserNode` connected beside the page's nodes; it is
 * disconnected when the meter or the panel is hidden.
 *
 * @remarks
 * While loaded, the context constructors are wrapped in a `Proxy`, and `connect`,
 * `disconnect`, `start` and the context methods are wrapped on their prototypes. Removing
 * the plugin restores them, except where another script wrapped them again later.
 *
 * A context made before the plugin loaded is found when it next creates or connects a node
 * or is resumed, and what it did earlier is not shown, so load the plugin automatically or
 * name it in `data-plugins`. Contexts and nodes are held weakly: they leave the list when
 * the browser collects them, which some browsers do for a node that still plays but that
 * no script refers to. Sources that have ended are removed, and at most 500 nodes are
 * listed per context. The meter mixes to mono.
 *
 * Needs `WeakRef`: Chrome 84, Firefox 79, Safari 14.1 (iOS 14.5). The panel says so in
 * older browsers.
 *
 * @example
 * import { init } from '@hinano/devtools'
 * import { webaudioPlugin } from '@hinano/devtools/webaudio'
 *
 * init({ plugins: [webaudioPlugin] })
 *
 * @example
 * <script src="https://cdn.jsdelivr.net/npm/@hinano/devtools@1/dist/hinano.js" data-plugins="webaudio"></script>
 */
export const webaudioPlugin = definePlugin({
  id: 'webaudio',
  name: 'WebAudio',
  setup() {
    const created = createAudioTracker(window as unknown as AudioWindow)
    tracker = created
    return () => {
      created.dispose()
      if (tracker === created) tracker = undefined
    }
  },
  render(container, context) {
    const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)
    const dispose = render(() => <WebAudioPanel context={context} tracker={tracker!} />, container)
    return () => {
      dispose()
      removeStyle()
    }
  },
})

export { createAudioTracker } from './tracker'
export type {
  AudioTracker,
  AudioWindow,
  ContextInfo,
  Graph,
  Link,
  NodeInfo,
  SourceState,
  Suspender,
  Tap,
} from './tracker'

export default webaudioPlugin
