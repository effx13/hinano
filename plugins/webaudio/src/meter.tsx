import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { formatDb, measure } from './describe'
import type { AudioTracker } from './tracker'

const TEXT_MS = 150

/** Waveform and level of what reaches a context's destination. Taps it while mounted. */
export function Meter(props: { tracker: AudioTracker; id: number }) {
  let canvas!: HTMLCanvasElement
  const [text, setText] = createSignal('')
  const [clipping, setClipping] = createSignal(false)

  onMount(() => {
    const tap = props.tracker.tap(props.id)
    if (!tap) {
      setText('This context cannot be measured.')
      return
    }
    const { analyser } = tap
    analyser.fftSize = 1024
    const samples = new Float32Array(analyser.fftSize)
    let frame = 0
    let last = 0

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      analyser.getFloatTimeDomainData(samples)
      const ratio = window.devicePixelRatio || 1
      const width = Math.round(canvas.clientWidth * ratio)
      const height = Math.round(canvas.clientHeight * ratio)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const ctx = canvas.getContext('2d')
      if (ctx) {
        const y = (value: number) => ((1 - Math.max(-1, Math.min(1, value))) / 2) * (height - 2) + 1
        ctx.clearRect(0, 0, width, height)
        ctx.lineWidth = ratio
        ctx.strokeStyle = getComputedStyle(canvas).color
        ctx.beginPath()
        for (let i = 0; i < samples.length; i++) {
          ctx.lineTo((i / (samples.length - 1)) * width, y(samples[i]!))
        }
        ctx.stroke()
      }
      if (now - last < TEXT_MS) return
      last = now
      const level = measure(samples)
      setClipping(level.peak >= 0)
      setText(
        tap.sources()
          ? `Peak ${formatDb(level.peak)} · RMS ${formatDb(level.rms)}`
          : 'No known node feeds the destination.',
      )
    }
    frame = requestAnimationFrame(draw)
    onCleanup(() => {
      cancelAnimationFrame(frame)
      tap.dispose()
    })
  })

  return (
    <>
      <canvas ref={canvas} class="wa-wave" aria-hidden="true" />
      <div class="wa-level">
        <span>{text()}</span>
        <Show when={clipping()}>
          <span class="wa-clip">Clipping</span>
        </Show>
      </div>
    </>
  )
}
