import type { TanstackFormHookHandle } from '@hinano/hooks'
import { formatTime } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import { RefreshIcon } from '@hinano/ui/icons'
import { JsonTree } from '@hinano/ui/json-tree'
import { EmptyState, KeyValueList, Section, Tabs } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Match, onCleanup, Show, Switch } from 'solid-js'
import { errorTexts, fieldNames, formLabel, preview, valueAt } from './format'
import { createTracker } from './tracker'
import type { FormEntry, FormState, Submission } from './tracker'

const FORM_FLAGS = [
  'canSubmit',
  'isValid',
  'isFormValid',
  'isFieldsValid',
  'isValidating',
  'isSubmitting',
  'isSubmitted',
  'isSubmitSuccessful',
  'isDirty',
  'isTouched',
  'isBlurred',
  'isDefaultValue',
  'submissionAttempts',
]

const FIELD_FLAGS = [
  'isTouched',
  'isBlurred',
  'isDirty',
  'isDefaultValue',
  'isValid',
  'isValidating',
]

function Flags(props: { of: Record<string, unknown>; names: string[] }) {
  return (
    <KeyValueList
      items={props.names
        .filter((name) => props.of[name] !== undefined)
        .map((name) => [name, String(props.of[name])] as const)}
    />
  )
}

function Errors(props: { of: unknown }) {
  return <For each={errorTexts(props.of)}>{(text) => <div class="tsform-error">{text}</div>}</For>
}

function Chip(props: { kind?: 'bad' | 'good' | undefined; children: string }) {
  return <span class={`tsform-chip tsform-${props.kind ?? 'plain'}`}>{props.children}</span>
}

function Summary(props: { state: FormState }) {
  return (
    <div class="tsform-summary">
      <Chip kind={props.state.canSubmit ? 'good' : 'bad'}>
        {props.state.canSubmit ? 'Can submit' : 'Cannot submit'}
      </Chip>
      <Chip kind={props.state.isValid ? undefined : 'bad'}>
        {props.state.isValid ? 'Valid' : 'Invalid'}
      </Chip>
      <Chip>{props.state.isDirty ? 'Dirty' : 'Pristine'}</Chip>
      <Show when={props.state.isValidating}>
        <Chip>Validating</Chip>
      </Show>
      <Show when={props.state.isSubmitting}>
        <Chip>Submitting</Chip>
      </Show>
      <Show when={props.state.isSubmitted}>
        <Chip kind={props.state.isSubmitSuccessful ? 'good' : 'bad'}>
          {props.state.isSubmitSuccessful ? 'Submitted' : 'Submit failed'}
        </Chip>
      </Show>
    </div>
  )
}

function Field(props: { name: string; state: FormState }) {
  const [open, setOpen] = createSignal(false)
  const value = createMemo(() => valueAt(props.state.values, props.name))
  const meta = createMemo(() => props.state.fieldMeta?.[props.name] ?? {})
  const errors = createMemo(() => errorTexts(meta().errors))

  return (
    <li class="tsform-item">
      <button
        type="button"
        class="tsform-row"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <span class="tsform-name">{props.name}</span>
        <span class="tsform-value">{preview(value())}</span>
        <Show when={meta().isValidating}>
          <Chip>validating</Chip>
        </Show>
        <Show when={meta().isTouched}>
          <Chip>touched</Chip>
        </Show>
        <Show when={meta().isDirty}>
          <Chip>dirty</Chip>
        </Show>
        <Show when={errors().length}>
          <Chip kind="bad">{`${errors().length} ${errors().length > 1 ? 'errors' : 'error'}`}</Chip>
        </Show>
      </button>
      <Show when={errors().length}>
        <div class="tsform-errors">
          <Errors of={meta().errors} />
        </div>
      </Show>
      <Show when={open()}>
        <div class="tsform-detail">
          <JsonTree name="value" value={value()} expandDepth={2} />
          <Flags of={meta()} names={FIELD_FLAGS} />
          <JsonTree name="errorMap" value={meta().errorMap} expandDepth={1} />
          <JsonTree name="errorSourceMap" value={meta().errorSourceMap} expandDepth={0} />
        </div>
      </Show>
    </li>
  )
}

function StateTab(props: { state: FormState; options: unknown }) {
  const values = createMemo(() => props.state.values)
  return (
    <>
      <Section title="Values">
        <JsonTree value={values()} expandDepth={2} />
      </Section>
      <Show when={errorTexts(props.state.errors).length}>
        <Section title="Form errors">
          <Errors of={props.state.errors} />
        </Section>
      </Show>
      <Section title="Status">
        <Flags of={props.state} names={FORM_FLAGS} />
      </Section>
      <Section title="Full state" open={false}>
        <JsonTree value={props.state} />
      </Section>
      <Section title="Options" open={false}>
        <JsonTree value={props.options} />
      </Section>
    </>
  )
}

function Attempt(props: { of: Submission }) {
  return (
    <li class="tsform-item tsform-attempt">
      <div class="tsform-line">
        <span class="tsform-value">Attempt {props.of.attempt}</span>
        <span class="muted">{formatTime(props.of.time)}</span>
        <Chip kind={props.of.successful ? 'good' : 'bad'}>
          {props.of.successful ? 'Succeeded' : 'Failed'}
        </Chip>
      </div>
      <Show when={props.of.reason}>
        <div>{props.of.reason}</div>
      </Show>
      <Errors of={props.of.errors} />
    </li>
  )
}

type Tab = 'fields' | 'state' | 'submissions'

export function FormPanel(props: { context: PluginContext }) {
  const { ui } = props.context
  const hook = props.context.hook<TanstackFormHookHandle>('tanstack-form')
  const target =
    (globalThis as { __TANSTACK_EVENT_TARGET__?: EventTarget }).__TANSTACK_EVENT_TARGET__ ?? window

  const [version, setVersion] = createSignal(0)
  const [chosen, setChosen] = createSignal<string>()
  const [tab, setTab] = createSignal<Tab>('fields')

  const tracker = createTracker(
    target,
    () => hook?.events.values() ?? [],
    () => setVersion((value) => value + 1),
  )
  const toggle = (active: boolean) => (active ? tracker.start() : tracker.stop())
  onCleanup(ui.onVisibilityChange(toggle))
  onCleanup(() => tracker.stop())
  toggle(ui.isActive())

  const forms = createMemo(() => (version(), tracker.forms()))
  const id = createMemo(
    () =>
      (
        forms().find((item) => item.id === chosen()) ??
        forms().find((item) => item.mounted) ??
        forms()[0]
      )?.id,
  )
  const form = () => forms().find((item) => item.id === id())
  const label = (option: string) => {
    const item = forms().find((candidate) => candidate.id === option)
    const text = item ? formLabel(item) : option
    return text.length > 60 ? `${text.slice(0, 59)}…` : text
  }

  return (
    <div class="tsform">
      <Show
        when={id()}
        keyed
        fallback={
          <EmptyState
            title="No forms yet"
            description={
              hook
                ? 'Only development builds of TanStack Form v1 report their forms. A form shows up about 3 seconds after the first one mounts.'
                : 'The TanStack Form hook is not installed. Load hinano before the page mounts its forms, and keep the hook enabled in Settings.'
            }
          />
        }
      >
        {(current) => {
          const entry = createMemo<FormEntry>(
            (last) => ({ ...(forms().find((item) => item.id === current) ?? last) }),
            form()!,
          )
          const state = createMemo(() => entry().state)
          const names = createMemo(() => fieldNames(state()))
          const submissions = createMemo(() => entry().submissions.slice().reverse())
          return (
            <>
              <Toolbar>
                <select
                  class="select tsform-picker"
                  aria-label="Form"
                  onChange={(event) => setChosen(event.currentTarget.value)}
                >
                  <For each={forms().map((item) => item.id)}>
                    {(option) => (
                      <option value={option} selected={option === current}>
                        {label(option)}
                      </option>
                    )}
                  </For>
                </select>
                <ToolbarButton label="Refresh" onClick={() => tracker.refresh()}>
                  <RefreshIcon />
                </ToolbarButton>
                <button
                  type="button"
                  class="button"
                  disabled={!entry().mounted}
                  onClick={() => tracker.command('request-form-reset', current)}
                >
                  Reset
                </button>
                <button
                  type="button"
                  class="button"
                  title="Submit even if canSubmit is false"
                  disabled={!entry().mounted}
                  onClick={() => tracker.command('request-form-force-submit', current)}
                >
                  Force submit
                </button>
              </Toolbar>
              <Summary state={state()} />
              <Tabs
                tabs={[
                  { id: 'fields', label: 'Fields' },
                  { id: 'state', label: 'State' },
                  { id: 'submissions', label: 'Submissions' },
                ]}
                active={tab()}
                onChange={(next) => setTab(next as Tab)}
              />
              <div class="tsform-body" role="tabpanel" aria-label="Form details" tabindex="0">
                <Switch>
                  <Match when={tab() === 'fields'}>
                    <Show
                      when={names().length}
                      fallback={<EmptyState title="This form has no fields" />}
                    >
                      <ul class="tsform-list">
                        <For each={names()}>{(name) => <Field name={name} state={state()} />}</For>
                      </ul>
                    </Show>
                  </Match>
                  <Match when={tab() === 'state'}>
                    <StateTab state={state()} options={entry().options} />
                  </Match>
                  <Match when={tab() === 'submissions'}>
                    <Show
                      when={submissions().length}
                      fallback={<EmptyState title="No submissions yet" />}
                    >
                      <ol class="tsform-list">
                        <For each={submissions()}>{(item) => <Attempt of={item} />}</For>
                      </ol>
                    </Show>
                  </Match>
                </Switch>
              </div>
            </>
          )
        }}
      </Show>
    </div>
  )
}
