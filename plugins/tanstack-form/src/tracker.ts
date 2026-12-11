import type { TanstackFormEvent } from '@hinano/hooks'

type FormEvent = CustomEvent<TanstackFormEvent>

/** Commands a form accepts from devtools. */
export type FormCommand = 'request-form-state' | 'request-form-reset' | 'request-form-force-submit'

/** One finished submission of a form. */
export interface Submission {
  readonly attempt: number
  readonly successful: boolean
  /** Why it failed, or an empty string. */
  readonly reason: string
  readonly errors: readonly unknown[]
  /** Epoch milliseconds. */
  readonly time: number
}

export interface FieldMeta {
  readonly errors?: readonly unknown[]
  readonly [key: string]: unknown
}

export interface FormState {
  readonly values?: unknown
  readonly errors?: readonly unknown[]
  readonly fieldMeta?: Readonly<Record<string, FieldMeta | undefined>>
  readonly [key: string]: unknown
}

export interface FormEntry {
  readonly id: string
  /** 1-based, in the order the forms were seen. */
  readonly number: number
  mounted: boolean
  state: FormState
  options: unknown
  readonly submissions: Submission[]
}

const DISPATCH = 'tanstack-dispatch-event'
const PLUGIN = 'form-devtools'
const MAX_SUBMISSIONS = 20
const MAX_UNMOUNTED = 5
const RECHECK = 400

const REASONS: Record<string, string> = {
  validateAllFields: 'Field validation failed',
  validate: 'Form validation failed',
  inflight: 'onSubmit threw',
}

/**
 * Keeps the state of every TanStack form on the page, from the events the forms send.
 *
 * @param target - Where the events are dispatched.
 * @param recorded - Events from before, from the early hook.
 * @param onChange - Called whenever a form changed.
 */
export function createTracker(
  target: EventTarget,
  recorded: () => Iterable<FormEvent>,
  onChange: () => void,
) {
  const forms = new Map<string, FormEntry>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let listening = false
  let silent = false
  let count = 0

  const ingest = ({ detail, timeStamp }: FormEvent) => {
    const { id, state, options, ...rest } = detail.payload
    const form = forms.get(id)

    if (detail.type === `${PLUGIN}:form-api` || detail.type === `${PLUGIN}:form-state`) {
      if (form) {
        if (detail.type === `${PLUGIN}:form-api`) {
          form.mounted = true
          form.options = options
        }
        form.state = state as FormState
      } else {
        forms.set(id, {
          id,
          number: ++count,
          mounted: true,
          state: state as FormState,
          options,
          submissions: [],
        })
      }
    } else if (!form) {
      return
    } else if (detail.type === `${PLUGIN}:form-unmounted`) {
      form.mounted = false
      const gone = [...forms.values()].filter((item) => !item.mounted && item !== form)
      if (gone.length >= MAX_UNMOUNTED) forms.delete(gone[0]!.id)
    } else if (detail.type === `${PLUGIN}:form-submission`) {
      const time = Math.round(performance.timeOrigin + timeStamp)
      const attempt = rest.submissionAttempt ?? 0
      if (form.submissions.some((item) => item.time === time && item.attempt === attempt)) return
      form.submissions.push({
        attempt,
        successful: rest.successful === true,
        reason: REASONS[rest.stage as string] ?? '',
        errors: 'onError' in rest ? [rest.onError] : ((rest.errors as unknown[]) ?? []),
        time,
      })
      form.submissions.sort((a, b) => a.time - b.time)
      if (form.submissions.length > MAX_SUBMISSIONS) form.submissions.shift()
    }
    return true
  }

  const send = (command: FormCommand, id: string) =>
    target.dispatchEvent(
      new CustomEvent(`${PLUGIN}:${command}`, {
        detail: { type: `${PLUGIN}:${command}`, payload: { id }, pluginId: PLUGIN },
      }),
    )

  // Forms answer synchronously, so one that stays silent is gone.
  const refresh = () => {
    clearTimeout(timer)
    timer = undefined
    silent = true
    try {
      for (const form of forms.values()) {
        if (!form.mounted) continue
        form.mounted = false
        send('request-form-state', form.id)
      }
    } finally {
      silent = false
    }
    onChange()
  }

  const listen = (event: Event) => {
    const { detail } = event as FormEvent
    if (detail?.pluginId !== PLUGIN || !ingest(event as FormEvent) || silent) return
    // All forms share one throttle, so an update can get lost to another form's.
    if (detail.type === `${PLUGIN}:form-state`) timer ??= setTimeout(refresh, RECHECK)
    onChange()
  }

  return {
    forms: (): FormEntry[] => [...forms.values()],

    /** Starts listening, after catching up on what happened before. */
    start() {
      if (listening) return
      listening = true
      for (const event of recorded()) ingest(event)
      // The early hook lists the latest state of a form after its submissions.
      for (const event of recorded()) if ('submissionAttempt' in event.detail.payload) ingest(event)
      target.addEventListener(DISPATCH, listen)
      refresh()
    },

    stop() {
      listening = false
      clearTimeout(timer)
      timer = undefined
      target.removeEventListener(DISPATCH, listen)
    },

    refresh,

    /** Resets the form to its default values, or submits it without checking `canSubmit`. */
    command(command: FormCommand, id: string) {
      send(command, id)
      refresh()
    },
  }
}
