import css from './styles.css?inline'

/**
 * Theme tokens (`--noah-bg`, `--noah-text`, `--noah-accent`, `--noah-font-mono`
 * and the rest) and the base styles of every `@noah/ui` component, as a CSS
 * string.
 *
 * The noah shell already injects this into the devtools shadow root, inside a
 * `.noah` element whose `data-theme` follows the light or dark theme. Panels
 * rendered into their `container` therefore do not need to inject it, and
 * should style themselves with the `--noah-*` custom properties so they follow
 * the theme.
 *
 * @remarks
 * Inject it yourself only when you render `@noah/ui` components somewhere the
 * shell's styles do not reach, such as a plugin iframe. The tokens are defined
 * on `.noah` and `.noah-frame`, with dark values under `[data-theme='dark']`,
 * so give the frame's root element the `noah-frame` class. Styles for
 * `CodeViewer` are not included; see `codeViewerStyles` in
 * `@noah/ui/code-highlight`.
 *
 * @example
 * import { injectStyle } from '@noah/plugin-kit'
 * import { uiStyles } from '@noah/ui/styles'
 *
 * injectStyle(frameDocument, uiStyles, context.ui.nonce)
 * frameDocument.documentElement.classList.add('noah-frame')
 */
export const uiStyles: string = css
