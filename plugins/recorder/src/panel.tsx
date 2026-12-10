import { copyText } from '@hinano/plugin-kit'
import type { PluginContext } from '@hinano/plugin-kit'
import {
  ChevronLeftIcon,
  CopyIcon,
  DownloadIcon,
  Icon,
  PlayIcon,
  PlusIcon,
  RecordIcon,
  TrashIcon,
} from '@hinano/ui/icons'
import { CodeView, EmptyState, Tabs } from '@hinano/ui/layout'
import { Toolbar, ToolbarButton, ToolbarDivider, ToolbarSelect } from '@hinano/ui/toolbar'
import { createMemo, createSignal, For, Index, Show } from 'solid-js'
import type { Recorder } from './controller'
import { exportRecording, fileName } from './export'
import type { Format } from './export'
import { selectorLabel } from './selectors'
import {
  cleanTimeout,
  formatSelectors,
  MAX_STEPS,
  readSelectors,
  stepDetail,
  stepTitle,
} from './steps'
import type { Recording, Step } from './types'

const SPEEDS = [
  { value: '100', label: 'Fast' },
  { value: '500', label: 'Normal' },
  { value: '1500', label: 'Slow' },
] as const

type Speed = (typeof SPEEDS)[number]['value']

const FORMATS: ReadonlyArray<{ value: Format; label: string }> = [
  { value: 'json', label: 'Chrome Recorder JSON' },
  { value: 'playwright', label: 'Playwright' },
  { value: 'puppeteer', label: 'Puppeteer' },
]

const TABS = [
  { id: 'steps', label: 'Steps' },
  { id: 'export', label: 'Export' },
]

const MARKS = { done: '✓', failed: '✕', skipped: '–', current: '▸', none: '' }

type Mark = keyof typeof MARKS

const count = (steps: readonly Step[]) => (steps.length === 1 ? '1 step' : `${steps.length} steps`)

const StopIcon = () => (
  <Icon>
    <rect x="6" y="6" width="12" height="12" rx="1" />
  </Icon>
)

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Field(props: {
  label: string
  value: string
  type?: string
  onChange: (value: string) => void
}) {
  return (
    <label class="rec-field">
      <span>{props.label}</span>
      <input
        class="rec-input"
        type={props.type ?? 'text'}
        value={props.value}
        autocapitalize="off"
        autocomplete="off"
        spellcheck={false}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      />
    </label>
  )
}

function StepEditor(props: {
  step: Step
  full: boolean
  onChange: (patch: Partial<Step>) => void
  onReplay: () => void
  onWait: () => void
  onDelete: () => void
}) {
  const text = (key: 'url' | 'value' | 'key') => props.step[key] ?? ''
  const number = (key: 'x' | 'y' | 'timeout', value: string) => {
    const result = Number(value)
    if (!value.trim() || !Number.isFinite(result)) return
    props.onChange({ [key]: key === 'timeout' ? cleanTimeout(result) : result })
  }
  return (
    <div class="rec-editor">
      <Show when={props.step.selectors}>
        {(selectors) => (
          <label class="rec-field">
            <span>Selectors, one per line</span>
            <textarea
              class="rec-input"
              value={formatSelectors(selectors())}
              autocapitalize="off"
              spellcheck={false}
              onChange={(event) => {
                const next = readSelectors(event.currentTarget.value)
                if (next.length) props.onChange({ selectors: next })
                else event.currentTarget.value = formatSelectors(selectors())
              }}
            />
          </label>
        )}
      </Show>
      <Show when={props.step.type === 'navigate'}>
        <Field label="URL" value={text('url')} onChange={(url) => props.onChange({ url })} />
      </Show>
      <Show when={props.step.type === 'change'}>
        <Show
          when={!props.step.masked}
          fallback={<div class="muted">The value is a secret and was not recorded.</div>}
        >
          <Field
            label="Value"
            value={text('value')}
            onChange={(value) => props.onChange({ value })}
          />
        </Show>
      </Show>
      <Show when={props.step.type.startsWith('key')}>
        <Field
          label="Key"
          value={text('key')}
          onChange={(key) => key.trim() && props.onChange({ key: key.trim() })}
        />
      </Show>
      <Show when={props.step.type === 'scroll'}>
        <Field
          label="X"
          value={String(props.step.x ?? 0)}
          onChange={(value) => number('x', value)}
        />
        <Field
          label="Y"
          value={String(props.step.y ?? 0)}
          onChange={(value) => number('y', value)}
        />
      </Show>
      <Show when={props.step.selectors}>
        <Field
          label="Timeout (ms)"
          value={String(props.step.timeout ?? 5000)}
          onChange={(value) => number('timeout', value)}
        />
      </Show>
      <div class="rec-actions">
        <button type="button" class="button" onClick={() => props.onReplay()}>
          Replay from here
        </button>
        <Show when={props.step.selectors && props.step.type !== 'waitForElement'}>
          <button type="button" class="button" disabled={props.full} onClick={() => props.onWait()}>
            Wait for element first
          </button>
        </Show>
        <button type="button" class="button" onClick={() => props.onDelete()}>
          Delete step
        </button>
      </div>
    </div>
  )
}

function StepRow(props: {
  step: Step
  mark: Mark
  error?: string
  open?: boolean
  onToggle?: () => void
}) {
  const content = () => (
    <>
      <span class={`rec-mark rec-${props.mark}`} aria-hidden="true">
        {MARKS[props.mark]}
      </span>
      <span class="rec-type">
        {stepTitle(props.step)}
        <Show when={props.mark !== 'none'}>
          <span class="rec-sr">, {props.mark}</span>
        </Show>
      </span>
      <span class="rec-target">{stepDetail(props.step)}</span>
    </>
  )
  return (
    <>
      <Show when={props.onToggle} fallback={<div class="rec-row">{content()}</div>}>
        <button
          type="button"
          class="rec-row"
          aria-expanded={!!props.open}
          onClick={() => props.onToggle!()}
        >
          {content()}
        </button>
      </Show>
      <Show when={props.error}>
        <div class="rec-error">{props.error}</div>
      </Show>
    </>
  )
}

function Steps(props: { recorder: Recorder; recording: Recording; delay: number }) {
  const [open, setOpen] = createSignal<number>()
  const steps = () => props.recording.steps
  const progress = () => {
    const value = props.recorder.progress()
    return value?.id === props.recording.id ? value : undefined
  }
  const mark = (index: number): Mark => {
    const current = progress()
    if (!current) return 'none'
    if (current.skipped.includes(index)) return 'skipped'
    if (index < current.index) return 'done'
    if (index > current.index || current.state === 'stopped') return 'none'
    return current.state === 'failed' ? 'failed' : 'current'
  }
  const set = (next: Step[]) => props.recorder.setSteps(props.recording.id, next)

  return (
    <ol class="rec-list">
      <Index each={steps()}>
        {(step, index) => (
          <li>
            <StepRow
              step={step()}
              mark={mark(index)}
              error={
                progress()?.state === 'failed' && progress()!.index === index
                  ? progress()!.error
                  : undefined
              }
              open={open() === index}
              onToggle={() => setOpen(open() === index ? undefined : index)}
            />
            <Show when={open() === index}>
              <StepEditor
                step={step()}
                full={steps().length >= MAX_STEPS}
                onChange={(patch) =>
                  set(steps().map((item, at) => (at === index ? { ...item, ...patch } : item)))
                }
                onReplay={() => props.recorder.play(props.recording.id, props.delay, index)}
                onWait={() => {
                  const wait: Step = {
                    type: 'waitForElement',
                    target: 'main',
                    selectors: step().selectors,
                  }
                  set([...steps().slice(0, index), wait, ...steps().slice(index)])
                }}
                onDelete={() => {
                  setOpen(undefined)
                  set(steps().filter((_, at) => at !== index))
                }}
              />
            </Show>
          </li>
        )}
      </Index>
    </ol>
  )
}

function Secrets(props: {
  steps: readonly Step[]
  from: number
  onCancel: () => void
  onReplay: (values: Record<number, string>) => void
}) {
  const values: Record<number, string> = {}
  const fields = props.steps
    .map((step, index) => ({ step, index }))
    .filter(({ step, index }) => step.masked && index >= props.from)
  return (
    <form
      class="rec-form"
      autocomplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        props.onReplay(values)
      }}
    >
      <div>Secrets are not recorded. Fields left empty are skipped.</div>
      <For each={fields}>
        {({ step, index }) => (
          <Field
            label={`Step ${index + 1}: ${selectorLabel(step.selectors)}`}
            value=""
            type="password"
            onChange={(value) => {
              values[index] = value
            }}
          />
        )}
      </For>
      <div class="rec-actions">
        <button type="submit" class="button">
          Replay
        </button>
        <button type="button" class="button" onClick={() => props.onCancel()}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Export(props: { context: PluginContext; recording: Recording }) {
  const [format, setFormat] = createSignal<Format>('json')
  const [status, setStatus] = createSignal('')
  const code = createMemo(() => exportRecording(props.recording, format()))
  return (
    <>
      <Toolbar>
        <ToolbarSelect
          label="Format"
          value={format()}
          options={FORMATS}
          onChange={(value) => {
            setFormat(value)
            setStatus('')
          }}
        />
        <ToolbarButton
          label="Copy"
          onClick={() =>
            void copyText(code(), props.context.ui.root).then((ok) =>
              setStatus(ok ? 'Copied' : 'Copy failed'),
            )
          }
        >
          <CopyIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Download"
          onClick={() => download(fileName(props.recording, format()), code())}
        >
          <DownloadIcon />
        </ToolbarButton>
        <span class="rec-status muted" role="status">
          {status()}
        </span>
      </Toolbar>
      <div class="rec-scroll rec-code" tabindex="0" role="region" aria-label="Exported code">
        <CodeView code={code()} />
      </div>
    </>
  )
}

function Detail(props: { context: PluginContext; recorder: Recorder; recording: Recording }) {
  const { recorder } = props
  const [tab, setTab] = createSignal('steps')
  const [speed, setSpeed] = createSignal<Speed>('500')
  const id = () => props.recording.id
  const progress = () => {
    const value = recorder.progress()
    return value?.id === id() ? value : undefined
  }
  const running = () => progress()?.state === 'running'
  const status = () => {
    const current = progress()
    if (!current) return ''
    const total = props.recording.steps.length
    if (current.state === 'running') return `Step ${current.index + 1} of ${total}`
    if (current.state === 'failed') return `Failed at step ${current.index + 1}`
    return current.state === 'done' ? 'Finished' : 'Stopped'
  }
  const asking = () => {
    const question = recorder.asking()
    return question?.id === id() ? question : undefined
  }
  const play = () => {
    setTab('steps')
    recorder.play(id(), Number(speed()))
  }

  return (
    <>
      <Toolbar>
        <ToolbarButton label="All recordings" onClick={() => recorder.select(undefined)}>
          <ChevronLeftIcon />
        </ToolbarButton>
        <ToolbarDivider />
        <Show
          when={running()}
          fallback={
            <ToolbarButton label="Replay" onClick={play}>
              <PlayIcon />
            </ToolbarButton>
          }
        >
          <ToolbarButton label="Stop replay" onClick={() => recorder.stop()}>
            <StopIcon />
          </ToolbarButton>
        </Show>
        <ToolbarSelect label="Speed" value={speed()} options={SPEEDS} onChange={setSpeed} />
        <span class="rec-status muted" role="status">
          {status()}
        </span>
        <ToolbarButton label="Delete recording" onClick={() => recorder.remove(id())}>
          <TrashIcon />
        </ToolbarButton>
      </Toolbar>
      <div class="rec-title">
        <input
          class="rec-input"
          type="text"
          aria-label="Name"
          value={props.recording.title}
          onChange={(event) => {
            const title = event.currentTarget.value.trim().slice(0, 200)
            if (title) recorder.rename(id(), title)
            else event.currentTarget.value = props.recording.title
          }}
        />
      </div>
      <Show when={asking()}>
        {(question) => (
          <Secrets
            steps={props.recording.steps}
            from={question().from}
            onReplay={(values) => recorder.answer(values)}
            onCancel={() => recorder.answer()}
          />
        )}
      </Show>
      <Tabs tabs={TABS} active={tab()} onChange={setTab} />
      <Show
        when={tab() === 'steps'}
        fallback={<Export context={props.context} recording={props.recording} />}
      >
        <div class="rec-scroll">
          <Steps recorder={recorder} recording={props.recording} delay={Number(speed())} />
        </div>
      </Show>
    </>
  )
}

function Import(props: { recorder: Recorder; onClose: () => void }) {
  const [text, setText] = createSignal('')
  const [error, setError] = createSignal('')
  const add = (value: string) => {
    try {
      props.recorder.importText(value)
      props.onClose()
    } catch (reason) {
      setError((reason as Error).message)
    }
  }
  return (
    <form
      class="rec-form"
      onSubmit={(event) => {
        event.preventDefault()
        add(text())
      }}
    >
      <label class="rec-field">
        <span>Chrome Recorder JSON</span>
        <textarea
          class="rec-input"
          spellcheck={false}
          autocapitalize="off"
          onInput={(event) => setText(event.currentTarget.value)}
        />
      </label>
      <input
        class="rec-file"
        type="file"
        accept=".json,application/json"
        aria-label="Recording file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (!file) return
          void file.text().then(add, () => setError('The file could not be read.'))
        }}
      />
      <Show when={error()}>
        <div class="rec-error" role="alert">
          {error()}
        </div>
      </Show>
      <div class="rec-actions">
        <button type="submit" class="button" disabled={!text().trim()}>
          Import
        </button>
        <button type="button" class="button" onClick={() => props.onClose()}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function List(props: { recorder: Recorder }) {
  const { recorder } = props
  const [importing, setImporting] = createSignal(false)
  return (
    <>
      <Toolbar>
        <ToolbarButton label="Record" onClick={() => recorder.record()}>
          <RecordIcon />
        </ToolbarButton>
        <ToolbarButton
          label="Import recording"
          active={importing()}
          onClick={() => setImporting(!importing())}
        >
          <PlusIcon />
        </ToolbarButton>
        <Show when={!recorder.survivesLoad()}>
          <span class="rec-status muted">Recording ends when the page loads again</span>
        </Show>
      </Toolbar>
      <Show when={importing()}>
        <Import recorder={recorder} onClose={() => setImporting(false)} />
      </Show>
      <div class="rec-scroll">
        <Show
          when={recorder.recordings().length}
          fallback={
            <EmptyState
              title="No recordings"
              description="Record what you do on the page, then replay or export it."
            >
              <button type="button" class="button" onClick={() => recorder.record()}>
                Record
              </button>
            </EmptyState>
          }
        >
          <ul class="rec-list">
            <For each={recorder.recordings()}>
              {(recording) => (
                <li class="rec-item">
                  <button
                    type="button"
                    class="rec-open"
                    onClick={() => recorder.select(recording.id)}
                  >
                    <span class="rec-name">{recording.title}</span>
                    <span class="muted">{count(recording.steps)}</span>
                  </button>
                  <ToolbarButton
                    label={`Delete ${recording.title}`}
                    onClick={() => recorder.remove(recording.id)}
                  >
                    <TrashIcon />
                  </ToolbarButton>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </>
  )
}

function Live(props: { recorder: Recorder; steps: readonly Step[] }) {
  return (
    <>
      <Toolbar>
        <ToolbarButton label="Stop recording" active onClick={() => props.recorder.finish()}>
          <StopIcon />
        </ToolbarButton>
        <span class="rec-status muted" role="status">
          Recording · {count(props.steps)}
        </span>
      </Toolbar>
      <div class="rec-scroll">
        <ol class="rec-list">
          <Index each={props.steps}>
            {(step) => (
              <li>
                <StepRow step={step()} mark="none" />
              </li>
            )}
          </Index>
        </ol>
      </div>
    </>
  )
}

/** The Recorder panel UI. */
export function RecorderPanel(props: { context: PluginContext; recorder: Recorder }) {
  const { recorder } = props
  const recording = createMemo(() =>
    recorder.recordings().find((item) => item.id === recorder.selected()),
  )
  return (
    <div class="rec">
      <Show when={recorder.error()}>
        <div class="rec-error" role="alert">
          {recorder.error()}
        </div>
      </Show>
      <Show
        when={recorder.live()}
        fallback={
          <Show when={recording()} fallback={<List recorder={recorder} />}>
            {(current) => (
              <Detail context={props.context} recorder={recorder} recording={current()} />
            )}
          </Show>
        }
      >
        {(steps) => <Live recorder={recorder} steps={steps()} />}
      </Show>
    </div>
  )
}
