import type { JSX } from 'solid-js'
import { For, Show } from 'solid-js'
import type { Rendering, Toggle } from './controller'
import type { MediaEmulation } from './media'

function Check(props: {
  rendering: Rendering
  feature: Toggle
  label: string
  description: string
  disabled?: boolean
  children?: JSX.Element
}) {
  const id = `rendering-${props.feature}`
  return (
    <div class="rendering-item">
      <label class="rendering-check">
        <input
          type="checkbox"
          aria-describedby={`${id}-note`}
          disabled={props.disabled}
          checked={props.rendering.enabled(props.feature)}
          onChange={(event) => props.rendering.toggle(props.feature, event.currentTarget.checked)}
        />
        <span>{props.label}</span>
      </label>
      <p class="rendering-note" id={`${id}-note`}>
        {props.description}
        {props.children}
      </p>
    </div>
  )
}

function MediaSelect(props: {
  rendering: Rendering
  feature: keyof MediaEmulation
  label: string
  options: readonly string[]
}) {
  return (
    <label class="rendering-field">
      <span class="rendering-mono">{props.label}</span>
      <select
        class="rendering-select"
        value={props.rendering.media()[props.feature] ?? ''}
        onChange={(event) =>
          props.rendering.setMedia({
            ...props.rendering.media(),
            [props.feature]: event.currentTarget.value || undefined,
          })
        }
      >
        <option value="">No emulation</option>
        <For each={props.options}>
          {(option) => <option value={option}>{`${props.label}: ${option}`}</option>}
        </For>
      </select>
    </label>
  )
}

/** The Rendering panel: paint aids and media feature emulation. */
export function RenderingPanel(props: { rendering: Rendering }) {
  const r = props.rendering
  const active = () => !!(r.media().colorScheme || r.media().reducedMotion)

  return (
    <div class="rendering" role="region" aria-label="Rendering" tabindex="0">
      <section class="rendering-section" aria-labelledby="rendering-paint">
        <h2 id="rendering-paint">Show on the page</h2>
        <Check
          rendering={r}
          feature="touches"
          label="Show touches"
          description="Draws a circle under each finger, pen or pressed mouse button. Page events are not changed."
        />
        <Check
          rendering={r}
          feature="shifts"
          label="Layout shift regions"
          disabled={!r.shiftsSupported}
          description={
            r.shiftsSupported
              ? 'Flashes areas of the page that moved in a layout shift.'
              : 'This browser does not report layout shifts (Chromium only).'
          }
        >
          <Show when={r.enabled('shifts') && r.shifts().count}>
            {` ${r.shifts().count} shifts, total score ${r.shifts().score.toFixed(3)}.`}
          </Show>
        </Check>
        <Check
          rendering={r}
          feature="outline"
          label="Outline all elements"
          description="Outlines every element, colored by depth, to show the box structure."
        />
      </section>
      <section class="rendering-section" aria-labelledby="rendering-media">
        <h2 id="rendering-media">Emulate CSS media features</h2>
        <MediaSelect
          rendering={r}
          feature="colorScheme"
          label="prefers-color-scheme"
          options={['light', 'dark']}
        />
        <MediaSelect
          rendering={r}
          feature="reducedMotion"
          label="prefers-reduced-motion"
          options={['reduce', 'no-preference']}
        />
        <p class="rendering-note" role="status">
          <Show
            when={active()}
            fallback="Rewrites matching @media rules in the page's stylesheets and the results of matchMedia."
          >
            {`${r.stats().rules} media ${r.stats().rules === 1 ? 'rule' : 'rules'} changed in ${r.stats().sheets} ${r.stats().sheets === 1 ? 'stylesheet' : 'stylesheets'}.`}
            <Show when={r.stats().blocked}>
              {` ${r.stats().blocked} cross-origin ${r.stats().blocked === 1 ? 'stylesheet' : 'stylesheets'} cannot be changed.`}
            </Show>
          </Show>
        </p>
      </section>
    </div>
  )
}
