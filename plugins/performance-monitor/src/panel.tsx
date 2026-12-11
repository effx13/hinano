import type { PluginContext } from '@hinano/plugin-kit'
import { ClearIcon } from '@hinano/ui/icons'
import { Toolbar, ToolbarButton, ToolbarCheckbox, ToolbarSelect } from '@hinano/ui/toolbar'
import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js'
import type { Controller } from './controller'
import { drawGraph, prepareCanvas } from './graph'
import type { Metric } from './metrics'
import { latest, METRICS, NONE, range, scaleMax } from './metrics'
import { HISTORY } from './monitor'
import { CORNERS } from './overlay'

const PERIOD = `last ${HISTORY / 60} minutes`

interface RowProps {
  controller: Controller
  metric: Metric
  theme: () => unknown
}

function Graph(props: RowProps) {
  const [size, setSize] = createSignal({ width: 0, height: 0 })
  let canvas!: HTMLCanvasElement

  createEffect(() => {
    const observer = new ResizeObserver(() => {
      setSize({ width: canvas.clientWidth, height: canvas.clientHeight })
    })
    observer.observe(canvas)
    onCleanup(() => observer.disconnect())
  })
  createEffect(() => {
    props.controller.version()
    props.theme()
    const { width, height } = size()
    const draw = width > 0 && prepareCanvas(canvas, width, height)
    if (!draw) return
    const values = props.controller.monitor.history[props.metric.id]
    const style = getComputedStyle(canvas)
    draw.fillStyle = style.getPropertyValue('--hinano-border')
    for (let part = 1; part < 4; part++) {
      draw.fillRect(Math.round((width * part) / 4), 0, 1, height)
    }
    draw.fillRect(0, Math.round(height / 2), width, 1)
    const max = scaleMax(props.metric.floor, range(values)?.max ?? 0)
    drawGraph(draw, values, {
      y: 2,
      width,
      height: height - 3,
      max,
      capacity: HISTORY,
      color: style.color,
    })
    draw.font = `10px ${style.fontFamily}`
    draw.textBaseline = 'top'
    draw.fillStyle = style.getPropertyValue('--hinano-muted')
    draw.fillText(props.metric.format(max), 4, 4)
    draw.fillText(props.metric.format(max / 2), 4, Math.round(height / 2) + 3)
  })

  return (
    <canvas
      class="pm-graph"
      ref={canvas}
      role="img"
      aria-label={`${props.metric.label}, ${PERIOD}`}
    />
  )
}

function Row(props: RowProps) {
  const { controller, metric } = props
  const { monitor } = controller
  const supported = monitor.supports(metric.id)
  const values = () => (controller.version(), monitor.history[metric.id])
  const value = () => {
    const current = latest(values())
    return current === undefined ? NONE : metric.format(current)
  }
  const summary = () => {
    const found = range(values())
    if (!found) return ''
    const max = `max ${metric.format(found.max)}`
    return metric.id === 'fps' ? `min ${metric.format(found.min)}, ${max}` : max
  }

  return (
    <li class={`pm-metric pm-${metric.id}`}>
      <div class="pm-head">
        <label class="pm-label">
          <input
            type="checkbox"
            disabled={!supported}
            checked={supported && controller.shown(metric.id)}
            onChange={(event) => controller.setShown(metric.id, event.currentTarget.checked)}
          />
          <span class="pm-swatch" aria-hidden="true" />
          <span class="pm-name">
            {metric.label}
            <Show when={metric.id === 'busy'}>
              <span class="pm-note">
                {monitor.estimated ? 'Estimate from late timers' : 'Tasks over 50 ms'}
              </span>
            </Show>
          </span>
        </label>
        <Show
          when={supported}
          fallback={<span class="pm-note">Not supported by this browser</span>}
        >
          <span class="pm-numbers">
            <span class="pm-value">{value()}</span>
            <span class="pm-note">{summary()}</span>
          </span>
        </Show>
      </div>
      <Show when={supported && controller.shown(metric.id)}>
        <Graph {...props} />
      </Show>
    </li>
  )
}

/** The Performance monitor panel. */
export function MonitorPanel(props: { controller: Controller; context: PluginContext }) {
  const { controller, context } = props
  const [theme, setTheme] = createSignal(0)
  let frame = 0
  onCleanup(
    context.ui.onThemeChange(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTheme((value) => value + 1))
    }),
  )
  onCleanup(() => cancelAnimationFrame(frame))

  return (
    <div class="pm">
      <Toolbar>
        <ToolbarButton label="Clear" onClick={() => controller.clear()}>
          <ClearIcon />
        </ToolbarButton>
        <ToolbarCheckbox checked={controller.overlay()} onChange={controller.setOverlay}>
          Show on page when closed
        </ToolbarCheckbox>
        <ToolbarSelect
          label="Corner on page"
          value={controller.corner()}
          options={CORNERS}
          onChange={controller.setCorner}
        />
      </Toolbar>
      <div class="pm-body" tabindex="0" role="region" aria-label={`Metrics, ${PERIOD}`}>
        <ul class="pm-list">
          <For each={METRICS}>
            {(metric) => <Row controller={controller} metric={metric} theme={theme} />}
          </For>
        </ul>
      </div>
    </div>
  )
}
