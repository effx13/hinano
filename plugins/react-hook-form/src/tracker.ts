import type { ReactHookHandle } from '@hinano/hooks'
import { patchMethod } from '@hinano/plugin-kit'
import { asForm, fieldElement, formElement, formLabel } from './form'
import type { FormMethods } from './form'
import {
  commitHooks,
  componentName,
  findRoots,
  firstElement,
  propsOf,
  refValues,
  walkFibers,
} from './react'
import type { CommitHook, Fiber } from './react'

const SCAN_MS = 400
const UPDATE_MS = 100
const POLL_MS = 1000

/** A form found on the page. */
export interface TrackedForm {
  id: number
  label: string
  methods: FormMethods
}

/** What {@link createFormTracker} needs to know about the page. */
export interface TrackerOptions {
  win: Window & typeof globalThis
  hook?: ReactHookHandle
  /** Forms passed to the plugin, with the label to show. */
  forms?: ReadonlyArray<readonly [label: string, methods: FormMethods]>
  /** Called after the list of forms or anything inside one may have changed. */
  onChange(): void
}

/** Follows the forms on the page while started. */
export interface FormTracker {
  /** The forms found by the last scan. */
  list(): readonly TrackedForm[]
  /** Whether the last scan found a React tree. */
  hasReact(): boolean
  /** The element a field is bound to, including one behind a `Controller`. */
  elementOf(form: TrackedForm, name: string): HTMLElement | undefined
  /** Scans the page and starts following it. */
  start(): void
  /** Stops following and lets go of every form. */
  stop(): void
  /** Stops for good and restores the patched React hook. */
  dispose(): void
}

function later(run: () => void, ms: number): { (): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = undefined
      run()
    }, ms)
  }
  schedule.cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  return schedule
}

/** Finds React Hook Form forms in the page's React trees and reports their changes. */
export function createFormTracker(options: TrackerOptions): FormTracker {
  const { win, hook, onChange } = options
  const doc = win.document
  const ids = new WeakMap<object, number>()
  const subscriptions = new Map<object, () => void>()
  const patched = new Map<CommitHook, () => void>()
  let nextId = 1
  let active = false
  let react = false
  let reported = false
  let forms: TrackedForm[] = []
  let timer: ReturnType<typeof setInterval> | undefined

  const hooks = () => commitHooks(hook, win)

  const idOf = (control: object) => {
    let id = ids.get(control)
    if (!id) ids.set(control, (id = nextId++))
    return id
  }

  const collect = () => {
    const found = new Map<object, { methods: FormMethods; label: string }>()
    const add = (methods: FormMethods | undefined, component = '', label = '') => {
      if (!methods) return
      const known = found.get(methods.control)
      if (!known) {
        found.set(methods.control, {
          methods,
          label: label || formLabel(methods.control, component),
        })
      } else if (!known.methods.trigger) known.methods = methods
    }

    for (const [label, methods] of options.forms ?? []) add(methods, '', label)

    const roots = findRoots(hooks(), doc)
    reported = roots.reported
    react = roots.fibers.length > 0
    const props: FormMethods[] = []
    for (const root of roots.fibers) {
      walkFibers(root, (fiber) => {
        for (const value of refValues(fiber)) add(asForm(value), componentName(fiber))
        const methods = asForm(propsOf(fiber).control)
        if (methods) props.push(methods)
        return false
      })
    }
    // A control created outside of components only shows up as a `control` prop.
    for (const methods of props) add(methods)

    const used = new Map<string, number>()
    return [...found.values()].map(({ methods, label }): TrackedForm => {
      const count = (used.get(label) ?? 0) + 1
      used.set(label, count)
      return {
        id: idOf(methods.control),
        label: count > 1 ? `${label} (${count})` : label,
        methods,
      }
    })
  }

  const update = later(() => {
    if (active) onChange()
  }, UPDATE_MS)

  const scan = () => {
    if (!active) return
    for (const target of hooks()) watch(target)
    forms = collect()
    const controls = new Set<object>(forms.map((form) => form.methods.control))
    for (const [control, unsubscribe] of subscriptions) {
      if (controls.has(control)) continue
      unsubscribe()
      subscriptions.delete(control)
    }
    for (const { methods } of forms) {
      if (subscriptions.has(methods.control)) continue
      const subscription = methods.control._subjects.state.subscribe({ next: () => update() })
      subscriptions.set(methods.control, () => subscription.unsubscribe())
    }
    onChange()
  }

  const rescan = later(scan, SCAN_MS)

  // Patched once and left idle while stopped, since a patch below someone else's stays in place.
  const watch = (target: CommitHook) => {
    if (patched.has(target)) return
    try {
      const unpatch = patchMethod(
        target,
        'onCommitFiberRoot',
        (original) =>
          function (this: CommitHook, ...args: unknown[]) {
            if (active) rescan()
            return original.apply(this, args)
          },
      )
      patched.set(target, unpatch)
    } catch {}
  }

  // Blurring a field changes touchedFields silently unless the app reads it.
  const onBlur = () => update()

  const poll = () => {
    if (reported) update()
    else rescan()
  }

  const stop = () => {
    active = false
    clearInterval(timer)
    rescan.cancel()
    update.cancel()
    doc.removeEventListener('focusout', onBlur, true)
    for (const unsubscribe of subscriptions.values()) unsubscribe()
    subscriptions.clear()
    forms = []
  }

  const byName = (name: string, form: HTMLFormElement | undefined) => {
    const all = [...doc.getElementsByName(name)]
    return form ? all.find((element) => form.contains(element)) : all[0]
  }

  const byFiber = (match: (props: Record<string, unknown>) => boolean) => {
    let found: Fiber | undefined
    for (const root of findRoots(hooks(), doc).fibers) {
      walkFibers(root, (fiber) => {
        if (match(propsOf(fiber))) found = fiber
        return !!found
      })
      if (found) return firstElement(found)
    }
    return undefined
  }

  return {
    list: () => forms,
    hasReact: () => react,
    elementOf({ methods: { control } }, name) {
      return (
        fieldElement(control, name) ??
        byFiber((props) => props.name === name && props.control === control) ??
        byName(name, formElement(control)) ??
        (forms.length === 1 ? byFiber((props) => props.name === name) : undefined)
      )
    },
    start() {
      if (active) return
      active = true
      doc.addEventListener('focusout', onBlur, true)
      timer = setInterval(poll, POLL_MS)
      scan()
    },
    stop,
    dispose() {
      stop()
      for (const unpatch of patched.values()) unpatch()
      patched.clear()
    },
  }
}
