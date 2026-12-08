import { injectStyle } from '@hinano/plugin-kit'

const COLORS = ['#f44336', '#2196f3', '#4caf50', '#ff9800', '#9c27b0', '#00bcd4']
const SELF = ':not(hinano-devtools):not(hinano-overlay):not(hinano-rendering)'

/**
 * Stylesheet that outlines every element, colored by nesting depth. hinano's own elements
 * are left out.
 */
export const OUTLINE_CSS = COLORS.map(
  (color, depth) =>
    `${'* '.repeat(depth)}${SELF}{outline:1px solid ${color}!important;outline-offset:-1px!important}`,
).join('\n')

/**
 * Outlines every element on the page until the returned function is called.
 *
 * @param doc - Page document.
 * @param nonce - CSP nonce for browsers without constructable stylesheets.
 * @returns A function that removes the outlines.
 */
export function outlineElements(doc: Document, nonce?: string): () => void {
  return injectStyle(doc, OUTLINE_CSS, nonce)
}
