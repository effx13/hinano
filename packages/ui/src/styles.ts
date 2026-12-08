import css from './styles.css?inline'

/**
 * Theme tokens (`--hinano-bg`, `--hinano-text`, `--hinano-accent`, `--hinano-font-mono`
 * and the rest) and the base styles of every `@hinano/ui` component, as a CSS
 * string.
 *
 * The hinano shell already injects this into the devtools shadow root, inside a
 * `.hinano` element whose `data-theme` follows the light or dark theme. Panels
 * rendered into their `container` therefore do not need to inject it, and
 * should style themselves with the `--hinano-*` custom properties so they follow
 * the theme.
 *
 * @remarks
 * Inject it yourself only when you render `@hinano/ui` components somewhere the
 * shell's styles do not reach, such as a plugin iframe. The tokens are defined
 * on `.hinano` and `.hinano-frame`, with dark values under `[data-theme='dark']`,
 * so give the frame's root element the `hinano-frame` class. Styles for
 * `CodeViewer` are not included; see `codeViewerStyles` in
 * `@hinano/ui/code-highlight`.
 *
 * @example
 * import { injectStyle } from '@hinano/plugin-kit'
 * import { uiStyles } from '@hinano/ui/styles'
 *
 * injectStyle(frameDocument, uiStyles, context.ui.nonce)
 * frameDocument.documentElement.classList.add('hinano-frame')
 */
export const uiStyles: string = css
