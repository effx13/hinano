import { injectStyle } from '@hinano/plugin-kit'
import { HOST_STYLE } from './layer'

/** A vision deficiency that can be emulated. */
export type Vision =
  | 'blurredVision'
  | 'reducedContrast'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'achromatopsia'

/** Vision deficiencies and the labels Chrome DevTools gives them. */
export const VISIONS: ReadonlyArray<{ value: Vision; label: string }> = [
  { value: 'blurredVision', label: 'Blurred vision' },
  { value: 'reducedContrast', label: 'Reduced contrast' },
  { value: 'protanopia', label: 'Protanopia (no red)' },
  { value: 'deuteranopia', label: 'Deuteranopia (no green)' },
  { value: 'tritanopia', label: 'Tritanopia (no blue)' },
  { value: 'achromatopsia', label: 'Achromatopsia (no color)' },
]

const ID = 'hinano-vision-filter'
const SVG = 'http://www.w3.org/2000/svg'

// Linear RGB rows from Machado, Oliveira and Fernandes (2009), severity 1.0.
const MATRICES: Partial<Record<Vision, number[]>> = {
  protanopia: [0.152, 1.053, -0.205, 0.115, 0.786, 0.099, -0.004, -0.048, 1.052],
  deuteranopia: [0.367, 0.861, -0.228, 0.28, 0.673, 0.047, -0.012, 0.043, 0.969],
  tritanopia: [1.256, -0.077, -0.179, -0.078, 0.931, 0.148, 0.005, 0.691, 0.304],
  achromatopsia: [0.213, 0.715, 0.072, 0.213, 0.715, 0.072, 0.213, 0.715, 0.072],
}

/**
 * Shows the page the way someone with a vision deficiency sees it, until the returned function
 * is called. It sets a CSS `filter` on the root element, so hinano's own UI is filtered too.
 *
 * @param doc - Page document.
 * @param vision - What to emulate.
 * @param nonce - CSP nonce for browsers without constructable stylesheets.
 * @returns A function that removes the filter.
 *
 * @example
 * const stop = emulateVision(document, 'achromatopsia')
 * stop()
 */
export function emulateVision(doc: Document, vision: Vision, nonce?: string): () => void {
  const matrix = MATRICES[vision]
  if (!matrix) {
    const filter = vision === 'blurredVision' ? 'blur(2px)' : 'contrast(0.5)'
    return injectStyle(doc, `:root{filter:${filter}!important}`, nonce)
  }
  const host = doc.createElement('hinano-rendering')
  host.style.cssText = HOST_STYLE
  const svg = doc.createElementNS(SVG, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  const filter = doc.createElementNS(SVG, 'filter')
  filter.id = ID
  const color = doc.createElementNS(SVG, 'feColorMatrix')
  const rows = [0, 3, 6].map((at) => `${matrix.slice(at, at + 3).join(' ')} 0 0`)
  color.setAttribute('values', `${rows.join(' ')} 0 0 0 1 0`)
  filter.append(color)
  svg.append(filter)
  host.append(svg)
  doc.documentElement.append(host)
  const removeStyle = injectStyle(doc, `:root{filter:url(#${ID})!important}`, nonce)
  return () => {
    removeStyle()
    host.remove()
  }
}
