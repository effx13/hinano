import type { PluginContext, SettingsField, SettingsSection } from '@hinano/plugin-kit'
import { createStorage } from '@hinano/plugin-kit'
import { createSignal, For, Match, onCleanup, onMount, Show, Switch } from 'solid-js'

function FieldView(props: { field: SettingsField; namespace: string }) {
  const storage = createStorage(props.namespace)
  const [value, setValue] = createSignal(storage.get<unknown>(props.field.key, undefined))

  const update = (next: unknown) => {
    setValue(() => next)
    storage.set(props.field.key, next)
  }

  return (
    <label class="field">
      <span>
        {props.field.label}
        <Show when={props.field.description}>
          <span class="muted"> {props.field.description}</span>
        </Show>
      </span>
      <Switch>
        <Match when={props.field.type === 'boolean'}>
          <input
            type="checkbox"
            checked={!!value()}
            onChange={(event) => update(event.currentTarget.checked)}
          />
        </Match>
        <Match when={props.field.type === 'select'}>
          <select
            class="select"
            value={String(value() ?? '')}
            onChange={(event) => update(event.currentTarget.value)}
          >
            <For each={props.field.options ?? []}>
              {(option) => <option value={option.value}>{option.label}</option>}
            </For>
          </select>
        </Match>
        <Match when={props.field.type === 'number'}>
          <input
            class="filter"
            type="number"
            value={String(value() ?? '')}
            onChange={(event) => update(Number(event.currentTarget.value))}
          />
        </Match>
        <Match when={props.field.type === 'text'}>
          <input
            class="filter"
            type="text"
            value={String(value() ?? '')}
            onChange={(event) => update(event.currentTarget.value)}
          />
        </Match>
      </Switch>
    </label>
  )
}

// Renders one contributed section; `fields` are stored in the contributing plugin's storage.
export function SectionView(props: { section: SettingsSection; context: PluginContext }) {
  let custom: HTMLDivElement | undefined

  onMount(() => {
    if (!custom || !props.section.render) return
    const cleanup = props.section.render(custom)
    if (cleanup) onCleanup(cleanup)
  })

  return (
    <section>
      <h2>{props.section.title}</h2>
      <For each={props.section.fields ?? []}>
        {(field) => <FieldView field={field} namespace={`plugin:${props.section.id}`} />}
      </For>
      <Show when={props.section.render}>
        <div ref={custom} />
      </Show>
    </section>
  )
}
