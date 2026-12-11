import type { FormEntry, FormState } from './tracker'

/** Short one-line text for a field's value. */
export function preview(value: unknown, max = 80): string {
  let text: string
  if (value === undefined) text = 'undefined'
  else if (typeof value === 'function') text = 'ƒ()'
  else if (typeof value === 'bigint') text = `${value}n`
  else if (value instanceof Date) text = String(value)
  else if (typeof File === 'function' && value instanceof File) text = `File ${value.name}`
  else {
    try {
      text = JSON.stringify(value) ?? String(value)
    } catch {
      text = Object.prototype.toString.call(value)
    }
  }
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/**
 * Text of validation errors, which are whatever the validator returned: strings, `Error`s,
 * Standard Schema issues, arrays of those, or objects of those keyed by field.
 */
export function errorTexts(error: unknown, depth = 0): string[] {
  if (error === undefined || error === null || error === false) return []
  if (typeof error === 'string') return [error]
  // Errors can be anything, such as React elements, which lead to the whole tree.
  if (depth > 4) return [preview(error)]
  if (Array.isArray(error)) return error.flatMap((item) => errorTexts(item, depth + 1))
  if (typeof error === 'object') {
    const { message } = error as { message?: unknown }
    if (typeof message === 'string') return [message]
    const entries = Object.entries(error).filter(
      ([key, item]) =>
        !key.startsWith('_') && (typeof item === 'object' || typeof item === 'string'),
    )
    if (entries.length) {
      return entries.flatMap(([key, item]) =>
        errorTexts(item, depth + 1).map((text) => `${key}: ${text}`),
      )
    }
  }
  return [preview(error)]
}

/** Reads a field's value by its TanStack Form name, such as `people[0].name`. */
export function valueAt(values: unknown, name: string): unknown {
  return name
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value === undefined || value === null ? undefined : (value as Record<string, unknown>)[key],
      values,
    )
}

/** Names of the mounted fields, in the order they were registered. */
export function fieldNames(state: FormState): string[] {
  const meta = state.fieldMeta ?? {}
  return Object.keys(meta).filter((name) => meta[name])
}

const GENERATED = /^[:_«]r|^[\da-f]{4,}(-[\da-f]{4,})+$/i

/** Name of a form for the picker: the app's `formId`, or a number and its first fields. */
export function formLabel(form: FormEntry): string {
  const fields = Object.keys((form.state.values as object | undefined) ?? {})
  const name = GENERATED.test(form.id)
    ? `Form ${form.number}${fields.length ? ` (${fields.slice(0, 3).join(', ')})` : ''}`
    : form.id
  return form.mounted ? name : `${name} (unmounted)`
}
