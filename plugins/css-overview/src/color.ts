/** An sRGB color. Channels are 0 to 255 and `a` is 0 to 1. */
export interface Color {
  r: number
  g: number
  b: number
  a: number
}

const RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/

const cache = /* @__PURE__ */ new Map<string, Color | undefined>()
let canvas: CanvasRenderingContext2D | null | undefined

function paint(value: string): Color | undefined {
  try {
    if (canvas === undefined) {
      const element = document.createElement('canvas')
      element.width = element.height = 1
      canvas = element.getContext('2d', { willReadFrequently: true })
    }
    if (!canvas || !CSS.supports('color', value)) return undefined
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = value
    canvas.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0, a = 0] = canvas.getImageData(0, 0, 1, 1).data
    return { r, g, b, a: a / 255 }
  } catch {
    return undefined
  }
}

/**
 * Reads a computed CSS color.
 *
 * @param value - A color from `getComputedStyle`, such as `rgb(0, 0, 0)` or `oklch(…)`.
 * Formats other than `rgb()` are converted to sRGB with a canvas, clipping wide-gamut colors.
 * @returns The color, or `undefined` when it cannot be read.
 */
export function parseColor(value: string): Color | undefined {
  if (cache.has(value)) return cache.get(value)
  const match = RGB.exec(value)
  const color = match
    ? {
        r: Number(match[1]),
        g: Number(match[2]),
        b: Number(match[3]),
        a: match[4] === undefined ? 1 : Number(match[4]) / (match[5] ? 100 : 1),
      }
    : paint(value)
  if (cache.size > 2000) cache.clear()
  cache.set(value, color)
  return color
}

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0').toUpperCase()

/** Formats a color as `#RRGGBB`, or `#RRGGBBAA` when it is translucent. */
export function toHex({ r, g, b, a }: Color): string {
  return `#${hex(r)}${hex(g)}${hex(b)}${a < 1 ? hex(a * 255) : ''}`
}

/**
 * Paints one color over another.
 *
 * @param top - The color in front, which may be translucent.
 * @param bottom - An opaque color.
 */
export function blend(top: Color, bottom: Color): Color {
  const mix = (a: number, b: number) => a * top.a + b * (1 - top.a)
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 }
}

function linear(channel: number): number {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** The WCAG relative luminance of a color, from 0 to 1, ignoring its alpha. */
export const luminance = ({ r, g, b }: Color) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

/** The WCAG contrast ratio of two opaque colors, from 1 to 21. */
export function contrastRatio(a: Color, b: Color): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Whether WCAG counts text as large: at least 24px, or 18.66px and bold. */
export function isLargeText(size: number, weight: number): boolean {
  return size >= 24 || (size >= 18.66 && weight >= 700)
}
