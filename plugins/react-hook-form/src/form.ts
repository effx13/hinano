import { isPlain, preview, sameValue } from './value'

type Bag = Record<string, unknown>

interface FieldRef {
  ref?: unknown
  refs?: unknown[]
  mount?: boolean
  disabled?: boolean
}

/** The internals of a React Hook Form `control` that the panel reads. */
export interface FormControl {
  _subjects: { state: { subscribe(observer: { next(): void }): { unsubscribe(): void } } }
  _formState: Bag
  _formValues: Bag
  _defaultValues?: Bag
  _fields: Bag
  _proxyFormState?: Bag
  _names?: { mount?: Set<string>; array?: Set<string>; disabled?: Set<string> }
  _reset?(): void
}

/** The methods of a form the panel calls, when it knows them. */
export interface FormMethods {
  control: FormControl
  trigger?(name?: string): Promise<boolean>
  reset?(): void
  resetField?(name: string): void
}

/** An error of a form. */
export interface ErrorInfo {
  type: string
  message: string
}

/** One row of the field list. */
export interface FieldInfo {
  name: string
  kind: 'field' | 'array' | 'error'
  value: string
  error: ErrorInfo | undefined
  dirty: boolean
  touched: boolean
  validating: boolean
  disabled: boolean
  unmounted: boolean
}

/** One entry of the form state. `value` is `undefined` when React Hook Form does not compute it. */
export interface StateInfo {
  key: string
  value: boolean | number | undefined
}

/** Everything the panel shows about a form at one moment. */
export interface FormInfo {
  state: StateInfo[]
  fields: FieldInfo[]
}

const isObject = (value: unknown): value is Bag => typeof value === 'object' && value !== null

/** Whether a value is a React Hook Form v7 `control`. */
export function isControl(value: unknown): value is FormControl {
  if (!isPlain(value)) return false
  const { state } = (value._subjects ?? {}) as Partial<FormControl['_subjects']>
  return (
    typeof state?.subscribe === 'function' &&
    isObject(value._formState) &&
    isObject(value._formValues) &&
    isObject(value._fields)
  )
}

/**
 * Recognizes what `useForm` or `createFormControl` returned, or a bare `control`.
 * Never reads `formState`, whose getters subscribe the form to more renders.
 */
export function asForm(value: unknown): FormMethods | undefined {
  try {
    if (isControl(value)) return { control: value }
    if (isPlain(value) && isControl(value.control)) return value as unknown as FormMethods
  } catch {}
  return undefined
}

/** Reads a React Hook Form path such as `items.0.name` or `items[0].name`. */
export function getPath(value: unknown, path: string): unknown {
  let current = value
  for (const key of path.split(/[.[\]"']+/)) {
    if (!key) continue
    if (!isObject(current)) return undefined
    current = current[key]
  }
  return current
}

function anyTrue(value: unknown): boolean {
  return isObject(value) ? Object.values(value).some(anyTrue) : !!value
}

const isError = (value: Bag) =>
  typeof value.type === 'string' ||
  typeof value.type === 'number' ||
  typeof value.message === 'string'

/** Lists every error of a form with its path, including `root` and form-level errors. */
export function listErrors(errors: unknown): Array<[string, ErrorInfo]> {
  const result: Array<[string, ErrorInfo]> = []
  const walk = (value: unknown, path: string, depth: number) => {
    if (!isPlain(value)) return
    if (path && isError(value)) {
      const { type, message } = value
      result.push([
        path,
        {
          type: isObject(type) ? '' : String(type ?? ''),
          message: typeof message === 'string' ? message : '',
        },
      ])
    } else if (depth < 12) {
      for (const key of Object.keys(value)) {
        walk(value[key], path ? `${path}.${key}` : key, depth + 1)
      }
    }
  }
  walk(errors, '', 0)
  return result
}

function fieldRef(control: FormControl, name: string): FieldRef | undefined {
  return (getPath(control._fields, name) as { _f?: FieldRef } | undefined)?._f
}

function isPastEnd(control: FormControl, array: string, name: string): boolean {
  const items = getPath(control._formValues, array)
  return Array.isArray(items) && parseInt(name.slice(array.length + 1), 10) >= items.length
}

/** Names of the registered fields, in registration order, each array before its items. */
export function fieldNames(control: FormControl): string[] {
  const { mount = [], array = [] } = control._names ?? {}
  const names = new Set<string>()
  for (const name of mount) {
    if (!fieldRef(control, name)) continue
    const parents = [...array].filter((parent) => name.startsWith(`${parent}.`))
    // React Hook Form can keep the fields of removed array items registered.
    if (parents.some((parent) => isPastEnd(control, parent, name))) continue
    for (const parent of parents) names.add(parent)
    names.add(name)
  }
  for (const name of array) names.add(name)
  return [...names]
}

const STATE = [
  'isDirty',
  'isValid',
  'isValidating',
  'isSubmitting',
  'isSubmitted',
  'isSubmitSuccessful',
  'submitCount',
  'isLoading',
  'disabled',
] as const

const ONLY_WHEN_TRUE = new Set<string>([
  'isValidating',
  'isSubmitSuccessful',
  'isLoading',
  'disabled',
])

/**
 * Takes a snapshot of a form without changing which parts of its state React Hook Form
 * computes.
 */
export function inspectForm(control: FormControl): FormInfo {
  const { _formState: state, _proxyFormState: proxy = {} } = control
  const errors = new Map(listErrors(state.errors))
  const arrays = control._names?.array

  const isDirty = (name: string) => {
    const flag = anyTrue(getPath(state.dirtyFields, name))
    const initial = getPath(control._defaultValues, name)
    if (proxy.dirtyFields || initial === undefined) return flag
    return !sameValue(initial, getPath(control._formValues, name))
  }

  const fields = fieldNames(control).map((name): FieldInfo => {
    const array = !!arrays?.has(name)
    const field = fieldRef(control, name)
    const key = array && errors.has(`${name}.root`) ? `${name}.root` : name
    const error = errors.get(key)
    errors.delete(key)
    const value = getPath(control._formValues, name)
    const size = Array.isArray(value) ? value.length : 0
    const items = size === 1 ? '1 item' : `${size} items`
    return {
      name,
      kind: array ? 'array' : 'field',
      value: array ? items : preview(value),
      error,
      dirty: isDirty(name),
      touched: anyTrue(getPath(state.touchedFields, name)),
      validating: anyTrue(getPath(state.validatingFields, name)),
      disabled: !!field?.disabled || !!control._names?.disabled?.has(name),
      unmounted: field?.mount === false,
    }
  })

  for (const [name, error] of errors) {
    const value = getPath(control._formValues, name)
    fields.push({
      name,
      kind: 'error',
      value: value === undefined ? '' : preview(value),
      error,
      dirty: false,
      touched: false,
      validating: false,
      disabled: false,
      unmounted: false,
    })
  }

  const read = (key: (typeof STATE)[number]) => {
    if (key === 'isDirty' && !proxy.isDirty) return fields.some((field) => field.dirty)
    if (key === 'isValid' && !proxy.isValid) return undefined
    return state[key] as boolean | number | undefined
  }

  return {
    state: STATE.map((key) => ({ key, value: read(key) })).filter(
      ({ key, value }) => value || !ONLY_WHEN_TRUE.has(key),
    ),
    fields,
  }
}

const isElement = (value: unknown): value is HTMLElement =>
  isObject(value) && value.nodeType === 1 && !!value.isConnected

/** Returns the DOM element React Hook Form holds for a field, if it holds one. */
export function fieldElement(control: FormControl, name: string): HTMLElement | undefined {
  const field = fieldRef(control, name)
  return [...(field?.refs ?? []), field?.ref].find(isElement)
}

/** Returns the `<form>` around the fields of a control. */
export function formElement(control: FormControl): HTMLFormElement | undefined {
  for (const name of fieldNames(control)) {
    const form = fieldElement(control, name)?.closest('form')
    if (form) return form
  }
  return undefined
}

/** Picks a readable label: the component unless it is minified, and the form's id or name. */
export function formLabel(control: FormControl, component: string): string {
  const form = formElement(control)
  // getAttribute, since an input named "id" or "name" shadows the property.
  const id = form?.getAttribute('id')
  const own = id ? `#${id}` : form?.getAttribute('name') || form?.getAttribute('aria-label')
  const label = [component.length > 2 ? component : '', own].filter(Boolean).join(' ')
  return label || fieldNames(control).slice(0, 3).join(', ') || 'Form'
}
