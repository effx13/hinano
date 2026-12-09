import { createFrame, h, injectStyle } from '@hinano/plugin-kit'
import type { Cleanup, FrameGlobals, PluginContext, PluginFrame } from '@hinano/plugin-kit'
import css from './embed.css?inline'
import type { Targets } from './targets'

export interface EmptyState {
  title: string
  steps: Array<{ text: string; code: string }>
}

export interface EmbedOptions<T> {
  context: PluginContext
  targets: Targets<T>
  title: string
  pickerLabel: string
  empty: EmptyState
  /** Source of the script that mounts the upstream panel inside the frame. */
  code: () => Promise<string>
  globals: (value: T) => Record<string, unknown>
  retarget: (globals: FrameGlobals, value: T) => void
}

// Hosts an upstream devtools bundle in a frame, with a picker for several targets
// and an empty state until the page exposes one.
export function renderEmbed<T>(container: HTMLElement, options: EmbedOptions<T>): Cleanup {
  const { context, targets } = options
  const removeStyle = injectStyle(context.ui.root, css, context.ui.nonce)

  const select = h('select', {
    attrs: { 'aria-label': options.pickerLabel },
    on: { change: () => targets.select(Number(select.value)) },
  })
  const bar = h('label', { className: 'hinano-embed-bar' }, options.pickerLabel, select)
  const body = h('div', { className: 'hinano-embed-body' })
  const heading = h('h2', null, options.empty.title)
  const hints = h(
    'div',
    null,
    options.empty.steps.map((step) => [h('p', null, step.text), h('pre', null, step.code)]),
  )
  const empty = h('div', { className: 'hinano-embed-empty' }, heading, hints)
  const root = h('div', { className: 'hinano-embed' }, bar, body, empty)
  container.appendChild(root)

  let frame: PluginFrame | undefined
  let disposed = false

  const renderPicker = () => {
    const list = targets.list.get()
    const selected = targets.selected.get()
    bar.hidden = list.length < 2
    select.textContent = ''
    select.append(
      ...list.map((target) =>
        h('option', { value: String(target.id), selected: target === selected }, target.label),
      ),
    )
  }

  const fail = (reason: string) => {
    frame?.destroy()
    frame = undefined
    body.hidden = true
    empty.hidden = false
    heading.textContent = 'The panel could not start'
    hints.textContent = ''
    hints.append(h('p', null, reason))
  }

  const mount = async (value: T) => {
    const code = await options.code()
    if (disposed || frame) return

    frame = createFrame(body, {
      title: options.title,
      nonce: context.ui.nonce,
      globals: { ...options.globals(value), styleNonce: context.ui.nonce },
      scripts: [{ text: code }],
    })
    frame.setTheme(context.ui.theme())

    await frame.ready
    // An inline script blocked by the page's CSP never sets `dispose`.
    if (!disposed && frame && !frame.globals.dispose) {
      fail(
        'The page blocked its script. On pages with a Content Security Policy, load hinano with a nonce.',
      )
    }
  }

  const show = () => {
    renderPicker()
    const target = targets.selected.get()
    body.hidden = !target
    empty.hidden = !!target
    if (!target) return

    if (frame) options.retarget(frame.globals, target.value)
    else void mount(target.value).catch((error: unknown) => fail(String(error)))
  }

  const offs = [
    targets.list.subscribe(renderPicker),
    targets.selected.subscribe(show),
    context.ui.onThemeChange((theme) => frame?.setTheme(theme)),
  ]
  show()

  return () => {
    disposed = true
    offs.forEach((off) => off())
    frame?.destroy()
    root.remove()
    removeStyle()
  }
}
