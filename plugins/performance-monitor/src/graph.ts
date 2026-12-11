/** Where and how a graph is drawn, in CSS pixels. */
export interface GraphStyle {
  x?: number
  y?: number
  width: number
  height: number
  max: number
  capacity: number
  color: string
}

/**
 * Turns a history into lines, one per stretch without gaps. The newest sample is on the
 * right edge, so the graph scrolls left as samples arrive.
 *
 * @param values - Samples, oldest first. `NaN` marks a gap.
 * @param style - Size and scale of the graph.
 * @returns Lines as lists of `[x, y]` points, with `0` at the bottom.
 */
export function graphLines(
  values: readonly number[],
  style: Omit<GraphStyle, 'color'>,
): Array<Array<[number, number]>> {
  const { x = 0, y = 0, width, height, max, capacity } = style
  const step = width / (capacity - 1)
  const lines: Array<Array<[number, number]>> = []
  let line: Array<[number, number]> | undefined
  values.slice(-capacity).forEach((value, index, shown) => {
    if (Number.isNaN(value)) {
      line = undefined
      return
    }
    if (!line) lines.push((line = []))
    const ratio = Math.min(Math.max(value / max, 0), 1)
    line.push([x + width - (shown.length - 1 - index) * step, y + (1 - ratio) * height])
  })
  return lines
}

/**
 * Sizes a canvas for the device pixel ratio and clears it.
 *
 * @param canvas - Canvas to prepare.
 * @param width - Width in CSS pixels.
 * @param height - Height in CSS pixels.
 * @returns A context that draws in CSS pixels, or `null` where canvas is unavailable.
 */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const ratio = canvas.ownerDocument.defaultView?.devicePixelRatio || 1
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight
  const draw = canvas.getContext('2d')
  draw?.setTransform(ratio, 0, 0, ratio, 0, 0)
  draw?.clearRect(0, 0, width, height)
  return draw
}

/** Draws a filled line graph. */
export function drawGraph(
  draw: CanvasRenderingContext2D,
  values: readonly number[],
  style: GraphStyle,
): void {
  const bottom = (style.y ?? 0) + style.height
  draw.strokeStyle = draw.fillStyle = style.color
  draw.lineWidth = 1.5
  draw.lineJoin = draw.lineCap = 'round'
  for (const line of graphLines(values, style)) {
    const first = line[0]!
    draw.beginPath()
    for (const [x, y] of line) draw.lineTo(x, y)
    if (line.length === 1) draw.lineTo(first[0] - 0.1, first[1])
    draw.stroke()
    draw.lineTo(line[line.length - 1]![0], bottom)
    draw.lineTo(first[0], bottom)
    draw.globalAlpha = 0.18
    draw.fill()
    draw.globalAlpha = 1
  }
}
