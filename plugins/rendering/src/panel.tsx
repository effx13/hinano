import type { JSX } from 'solid-js'
import { For, Show } from 'solid-js'
import type { Rendering, Toggle } from './controller'
import { MEDIA_FEATURES, MEDIA_TYPES } from './media'
import type { MediaEmulation } from './media'
import { VISIONS } from './vision'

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

function Field(props: {
  label: string
  mono?: boolean
  value: string | undefined
  options: ReadonlyArray<{ value: string; label: string }>
  onChange(value: string | undefined): void
}) {
  return (
    <label class="rendering-field">
      <span class="rendering-label" classList={{ 'rendering-mono': props.mono }}>
        {props.label}
      </span>
      <select
        class="rendering-select"
        value={props.value ?? ''}
        onChange={(event) => props.onChange(event.currentTarget.value || undefined)}
      >
        <option value="">No emulation</option>
        <For each={props.options}>
          {(option) => <option value={option.value}>{option.label}</option>}
        </For>
      </select>
    </label>
  )
}

const FIELDS = Object.entries(MEDIA_FEATURES).map(([key, { name, values }]) => ({
  key: key as keyof MediaEmulation,
  label: name,
  options: values.map((value) => ({ value, label: `${name}: ${value}` })),
}))

/** The Rendering panel: paint aids and media feature emulation. */
export function RenderingPanel(props: { rendering: Rendering }) {
  const r = props.rendering
  const active = () => Object.keys(r.media()).length > 0

  const change = (key: keyof MediaEmulation, value: string | undefined) =>
    r.setMedia({ ...r.media(), [key]: value })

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
        <h2 id="rendering-media">Emulate CSS media</h2>
        <Field
          label="Emulate CSS media type"
          value={r.media().mediaType}
          options={MEDIA_TYPES.map((value) => ({ value, label: value }))}
          onChange={(value) => change('mediaType', value)}
        />
        <For each={FIELDS}>
          {(field) => (
            <Field
              mono
              label={field.label}
              value={r.media()[field.key]}
              options={field.options}
              onChange={(value) => change(field.key, value)}
            />
          )}
        </For>
        <p class="rendering-note" role="status">
          <Show
            when={active()}
            fallback="Rewrites matching @media rules in the page's stylesheets and the results of matchMedia."
          >
            {`${r.stats().rules} media ${r.stats().rules === 1 ? 'rule' : 'rules'} changed.`}
            <Show when={r.stats().blocked}>
              {` ${r.stats().blocked} cross-origin ${r.stats().blocked === 1 ? 'stylesheet' : 'stylesheets'} cannot be changed.`}
            </Show>
          </Show>
        </p>
      </section>
      <section class="rendering-section" aria-labelledby="rendering-vision">
        <h2 id="rendering-vision">Emulate vision deficiencies</h2>
        <Field
          label="Vision"
          value={r.vision()}
          options={VISIONS}
          onChange={(value) => r.setVision(value)}
        />
        <p class="rendering-note">Filters the whole page, hinano included.</p>
      </section>
    </div>
  )
}
