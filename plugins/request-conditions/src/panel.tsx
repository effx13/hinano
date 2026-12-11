import { EditIcon, Icon, PlusIcon, TrashIcon } from '@hinano/ui/icons'
import { EmptyState } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarCheckbox, ToolbarSpacer } from '@hinano/ui/toolbar'
import { createEffect, createSignal, Index, on, Show } from 'solid-js'
import type { Conditions } from './controller'
import { Field, NumberInput, RuleForm } from './rule-form'
import {
  activeConditions,
  cleanRule,
  describeRule,
  describeThrottle,
  newRuleId,
  PRESETS,
  throttleOf,
} from './settings'
import type { ConditionRule, PresetId, Throttle } from './settings'
import { USER_AGENTS } from './user-agents'

const CUSTOM: { key: keyof Throttle; label: string; max: number }[] = [
  { key: 'latency', label: 'Latency (ms)', max: 600_000 },
  { key: 'failure', label: 'Failed requests (%)', max: 100 },
  { key: 'download', label: 'Download (kbps)', max: 10_000_000 },
  { key: 'upload', label: 'Upload (kbps)', max: 10_000_000 },
]

function RuleRow(props: {
  conditions: Conditions
  rule: ConditionRule
  first: boolean
  last: boolean
  onEdit: () => void
}) {
  const hits = () => props.conditions.hits()[props.rule.id] ?? 0
  return (
    <li class="conditions-rule" classList={{ 'conditions-disabled': !props.rule.enabled }}>
      <label class="conditions-switch">
        <input
          type="checkbox"
          aria-label={`Enable ${props.rule.pattern}`}
          checked={props.rule.enabled}
          onChange={(event) =>
            props.conditions.saveRule({ ...props.rule, enabled: event.currentTarget.checked })
          }
        />
      </label>
      <div class="conditions-summary">
        <div class="conditions-pattern">{props.rule.pattern}</div>
        <div class="conditions-detail">
          <span>{`${props.rule.method || 'Any method'}: ${describeRule(props.rule)}`}</span>
          <span class="conditions-hits">{`${hits()} affected`}</span>
        </div>
        <div class="conditions-actions">
          <ToolbarButton label={`Edit ${props.rule.pattern}`} onClick={() => props.onEdit()}>
            <EditIcon />
          </ToolbarButton>
          <ToolbarButton
            label={`Move up ${props.rule.pattern}`}
            disabled={props.first}
            onClick={() => props.conditions.moveRule(props.rule.id, -1)}
          >
            <Icon>
              <path d="M12 19V5M6 11l6-6 6 6" />
            </Icon>
          </ToolbarButton>
          <ToolbarButton
            label={`Move down ${props.rule.pattern}`}
            disabled={props.last}
            onClick={() => props.conditions.moveRule(props.rule.id, 1)}
          >
            <Icon>
              <path d="M12 5v14M6 13l6 6 6-6" />
            </Icon>
          </ToolbarButton>
          <ToolbarButton
            label={`Delete ${props.rule.pattern}`}
            onClick={() => props.conditions.removeRule(props.rule.id)}
          >
            <TrashIcon />
          </ToolbarButton>
        </div>
      </div>
    </li>
  )
}

function Throttling(props: { conditions: Conditions }) {
  const c = props.conditions
  const preset = () => c.settings().preset
  return (
    <section class="conditions-section" aria-labelledby="conditions-throttling">
      <h2 id="conditions-throttling">Network throttling</h2>
      <select
        class="conditions-input"
        aria-label="Network throttling"
        value={preset()}
        onChange={(event) => c.update({ preset: event.currentTarget.value as PresetId })}
      >
        <Index each={PRESETS}>{(item) => <option value={item().id}>{item().label}</option>}</Index>
      </select>
      <Show when={PRESETS.find((item) => item.id === preset())?.throttle}>
        <p class="conditions-note">{describeThrottle(throttleOf(c.settings()))}</p>
      </Show>
      <Show when={preset() === 'custom'}>
        <div class="conditions-fields">
          <Index each={CUSTOM}>
            {(field) => (
              <Field label={field().label}>
                <NumberInput
                  value={c.settings().custom[field().key]}
                  max={field().max}
                  onChange={(value) =>
                    c.update({ custom: { ...c.settings().custom, [field().key]: value } })
                  }
                />
              </Field>
            )}
          </Index>
        </div>
        <p class="conditions-note">0 means no limit.</p>
      </Show>
      <Show when={preset() === 'offline'}>
        <label class="conditions-check">
          <input
            type="checkbox"
            checked={c.settings().reportOffline}
            onChange={(event) => c.update({ reportOffline: event.currentTarget.checked })}
          />
          <span>Set navigator.onLine to false and send the offline event</span>
        </label>
      </Show>
    </section>
  )
}

/** The Request conditions panel: throttling, rules and the user agent. */
export function RequestConditionsPanel(props: { conditions: Conditions }) {
  const c = props.conditions
  const { settings } = c
  const [editing, setEditing] = createSignal<ConditionRule>()
  const agent = () => settings().userAgent
  const names = () => activeConditions(settings())
  const addRule = () => setEditing(cleanRule({ id: newRuleId() }))
  let body!: HTMLDivElement

  createEffect(
    on(
      editing,
      (rule) => {
        body.scrollTop = 0
        if (!rule) body.focus()
      },
      { defer: true },
    ),
  )

  return (
    <div class="conditions">
      <Toolbar>
        <ToolbarCheckbox checked={settings().enabled} onChange={(enabled) => c.update({ enabled })}>
          Enable conditions
        </ToolbarCheckbox>
        <ToolbarSpacer />
        <ToolbarButton label="Add rule" disabled={!!editing()} onClick={addRule}>
          <PlusIcon />
        </ToolbarButton>
      </Toolbar>
      <div
        class="conditions-banner"
        classList={{ 'conditions-on': settings().enabled && names().length > 0 }}
        role="status"
      >
        <Show when={names().length} fallback="No conditions set. Requests are not changed.">
          <span>{`${settings().enabled ? 'In effect' : 'Turned off'}: ${names().join(', ')}`}</span>
          <button
            type="button"
            class="button"
            onClick={() => c.update({ enabled: !settings().enabled })}
          >
            {settings().enabled ? 'Turn off' : 'Turn on'}
          </button>
        </Show>
      </div>
      <div
        class="conditions-scroll"
        ref={body}
        role="region"
        aria-label="Request conditions"
        tabindex="0"
      >
        <Show
          when={!editing()}
          fallback={
            <RuleForm
              rule={editing()!}
              isNew={!settings().rules.some((rule) => rule.id === editing()?.id)}
              onCancel={() => setEditing(undefined)}
              onSave={(rule) => {
                c.saveRule(rule)
                setEditing(undefined)
              }}
            />
          }
        >
          <Throttling conditions={c} />
          <section class="conditions-section" aria-labelledby="conditions-rules">
            <h2 id="conditions-rules">Rules</h2>
            <Show
              when={settings().rules.length}
              fallback={
                <EmptyState
                  title="No rules"
                  description="Rules block, delay, fail or mock requests by URL."
                >
                  <button type="button" class="button" onClick={addRule}>
                    Add rule
                  </button>
                </EmptyState>
              }
            >
              <p class="conditions-note">The first enabled rule that matches a request applies.</p>
              <ul class="conditions-rules">
                <Index each={settings().rules}>
                  {(rule, index) => (
                    <RuleRow
                      conditions={c}
                      rule={rule()}
                      first={index === 0}
                      last={index === settings().rules.length - 1}
                      onEdit={() => setEditing(rule())}
                    />
                  )}
                </Index>
              </ul>
            </Show>
          </section>
          <section class="conditions-section" aria-labelledby="conditions-agent">
            <h2 id="conditions-agent">User agent in JavaScript</h2>
            <select
              class="conditions-input"
              aria-label="User agent"
              value={agent()}
              onChange={(event) => c.update({ userAgent: event.currentTarget.value })}
            >
              <option value="">Use browser default</option>
              <Show when={agent() && !USER_AGENTS.some((item) => item.value === agent())}>
                <option value={agent()}>Custom</option>
              </Show>
              <Index each={USER_AGENTS}>
                {(item) => <option value={item().value}>{item().label}</option>}
              </Index>
            </select>
            <input
              class="conditions-input conditions-mono"
              type="text"
              aria-label="navigator.userAgent"
              aria-describedby="conditions-agent-note"
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              placeholder="Enter a custom user agent"
              value={agent()}
              onChange={(event) => c.update({ userAgent: event.currentTarget.value })}
            />
            <p class="conditions-note" id="conditions-agent-note">
              Changes what page scripts read. Requests keep the real User-Agent header.
            </p>
          </section>
          <section class="conditions-section" aria-labelledby="conditions-limits">
            <h2 id="conditions-limits">What is covered</h2>
            <p class="conditions-note">
              fetch and asynchronous XMLHttpRequest calls made by the page. Not covered: page
              navigations, images, scripts and stylesheets loaded by HTML or CSS, requests inside
              workers and service workers, synchronous XMLHttpRequest, WebSocket, EventSource and
              sendBeacon.
            </p>
          </section>
        </Show>
      </div>
    </div>
  )
}
