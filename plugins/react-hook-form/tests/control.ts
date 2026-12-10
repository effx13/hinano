import { vi } from 'vitest'
import type { FormControl } from '../src/form'

interface ControlOptions {
  fields?: string[]
  arrays?: string[]
  values?: Record<string, unknown>
  defaults?: Record<string, unknown>
  state?: Record<string, unknown>
  refs?: Record<string, unknown>
}

function setField(fields: Record<string, unknown>, name: string, ref: unknown): void {
  const keys = name.split('.')
  let node = fields
  for (const key of keys) node = (node[key] ??= {}) as Record<string, unknown>
  node._f = { name, mount: true, ref: ref ?? { name } }
}

/** A stand-in with the same internals as a React Hook Form control. */
export function createControl(options: ControlOptions = {}): FormControl & {
  observers: Set<{ next(): void }>
} {
  const { fields = [], arrays = [], values = {}, defaults = {}, state = {}, refs = {} } = options
  const observers = new Set<{ next(): void }>()
  const tree: Record<string, unknown> = {}
  for (const name of fields) setField(tree, name, refs[name])
  return {
    observers,
    _subjects: {
      state: {
        subscribe: vi.fn<(observer: { next(): void }) => { unsubscribe(): void }>((observer) => {
          observers.add(observer)
          return { unsubscribe: () => observers.delete(observer) }
        }),
      },
    },
    _formState: {
      errors: {},
      dirtyFields: {},
      touchedFields: {},
      validatingFields: {},
      isDirty: false,
      isValid: false,
      submitCount: 0,
      ...state,
    },
    _formValues: values,
    _defaultValues: defaults,
    _fields: tree,
    _proxyFormState: { isDirty: false, isValid: false, dirtyFields: false },
    _names: { mount: new Set(fields), array: new Set(arrays), disabled: new Set() },
  }
}
