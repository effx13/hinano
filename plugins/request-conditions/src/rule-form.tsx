import { createSignal, Index, onMount, Show } from 'solid-js'
import type { JSX } from 'solid-js'
import { cleanRule, METHODS, RULE_PRESETS } from './settings'
import type { ConditionRule, PresetId, RuleAction } from './settings'

const ACTIONS: { value: RuleAction; label: string }[] = [
  { value: 'block', label: 'Block' },
  { value: 'throttle', label: 'Throttle' },
  { value: 'delay', label: 'Delay' },
  { value: 'fail', label: 'Fail with a status' },
  { value: 'mock', label: 'Mock a response' },
]

export function Field(props: { label: string; wide?: boolean; children: JSX.Element }) {
  return (
    <label class="conditions-field" classList={{ 'conditions-wide': props.wide }}>
      <span>{props.label}</span>
      {props.children}
    </label>
  )
}

export function NumberInput(props: {
  value: number
  min?: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <input
      class="conditions-input"
      type="number"
      inputmode="numeric"
      min={props.min ?? 0}
      max={props.max}
      value={props.value}
      onChange={(event) => {
        const input = event.currentTarget
        const min = props.min ?? 0
        const value = Math.min(props.max, Math.max(min, input.valueAsNumber))
        props.onChange(Number.isFinite(value) ? value : min)
        input.value = String(props.value)
      }}
    />
  )
}

/** Form that adds or edits one rule. */
export function RuleForm(props: {
  rule: ConditionRule
  isNew: boolean
  onSave: (rule: ConditionRule) => void
  onCancel: () => void
}) {
  const [rule, setRule] = createSignal({ ...props.rule })
  const set = (change: Partial<ConditionRule>) => setRule((last) => ({ ...last, ...change }))
  const answers = () => rule().action === 'fail' || rule().action === 'mock'
  const [missing, setMissing] = createSignal(false)
  let pattern!: HTMLInputElement
  onMount(() => pattern.focus())

  const setAction = (action: RuleAction) => {
    const { status } = rule()
    const usual = action === 'fail' ? 500 : 200
    const keep = action === 'fail' ? status >= 400 : status < 400
    set({ action, status: keep ? status : usual })
  }

  return (
    <form
      aria-labelledby="conditions-form-title"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (rule().pattern.trim()) props.onSave(cleanRule(rule()))
        else {
          setMissing(true)
          pattern.focus()
        }
      }}
    >
      <h2 id="conditions-form-title">{props.isNew ? 'Add rule' : 'Edit rule'}</h2>
      <div class="conditions-fields">
        <Field label="URL text (* matches anything) or URL pattern" wide>
          <input
            ref={pattern}
            class="conditions-input conditions-mono"
            type="text"
            inputmode="url"
            required
            autocapitalize="off"
            autocomplete="off"
            spellcheck={false}
            placeholder="/api/*/users"
            value={rule().pattern}
            aria-invalid={missing()}
            aria-describedby="conditions-error"
            onInput={(event) => {
              set({ pattern: event.currentTarget.value })
              setMissing(false)
            }}
          />
        </Field>
        <p class="conditions-wide conditions-error" id="conditions-error" role="alert">
          {missing() ? "Pattern input can't be empty" : ''}
        </p>
        <Field label="Method">
          <select
            class="conditions-input"
            value={rule().method}
            onChange={(event) => set({ method: event.currentTarget.value })}
          >
            <option value="">Any</option>
            <Index each={METHODS}>{(method) => <option value={method()}>{method()}</option>}</Index>
          </select>
        </Field>
        <Field label="Action">
          <select
            class="conditions-input"
            value={rule().action}
            onChange={(event) => setAction(event.currentTarget.value as RuleAction)}
          >
            <Index each={ACTIONS}>
              {(action) => <option value={action().value}>{action().label}</option>}
            </Index>
          </select>
        </Field>
        <Show when={rule().action === 'throttle'}>
          <Field label="Throttling" wide>
            <select
              class="conditions-input"
              value={rule().preset}
              onChange={(event) => set({ preset: event.currentTarget.value as PresetId })}
            >
              <Index each={RULE_PRESETS}>
                {(preset) => <option value={preset().id}>{preset().label}</option>}
              </Index>
            </select>
          </Field>
        </Show>
        <Show when={rule().action === 'delay'}>
          <Field label="Shortest response time (ms)" wide>
            <NumberInput value={rule().delay} max={600_000} onChange={(delay) => set({ delay })} />
          </Field>
        </Show>
        <Show when={answers()}>
          <Field label="Status code (200 to 599)" wide={rule().action === 'fail'}>
            <NumberInput
              value={rule().status}
              min={200}
              max={599}
              onChange={(status) => set({ status })}
            />
          </Field>
        </Show>
        <Show when={rule().action === 'mock'}>
          <Field label="Content-Type">
            <input
              class="conditions-input"
              type="text"
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              value={rule().contentType}
              onInput={(event) => set({ contentType: event.currentTarget.value })}
            />
          </Field>
          <Field label="Body" wide>
            <textarea
              class="conditions-input conditions-body conditions-mono"
              rows="6"
              autocapitalize="off"
              spellcheck={false}
              value={rule().body}
              onInput={(event) => set({ body: event.currentTarget.value })}
            />
          </Field>
        </Show>
      </div>
      <div class="conditions-buttons">
        <button type="submit" class="button conditions-primary">
          Save
        </button>
        <button type="button" class="button" onClick={() => props.onCancel()}>
          Cancel
        </button>
      </div>
    </form>
  )
}
