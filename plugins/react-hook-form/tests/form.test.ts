import { describe, expect, it } from 'vitest'
import { asForm, fieldElement, fieldNames, formLabel, inspectForm, listErrors } from '../src/form'
import { preview, sameValue, toPlain } from '../src/value'
import { createControl } from './control'

const rows = (control: ReturnType<typeof createControl>) =>
  Object.fromEntries(inspectForm(control).fields.map((field) => [field.name, field]))

const stateOf = (control: ReturnType<typeof createControl>) =>
  Object.fromEntries(inspectForm(control).state.map(({ key, value }) => [key, value]))

describe('asForm', () => {
  it('accepts a control and anything that has one', () => {
    const control = createControl()
    const form = { control, trigger: async () => true }
    expect(asForm(control)).toEqual({ control })
    expect(asForm(form)).toBe(form)
  })

  it('never reads formState', () => {
    const form = {
      control: createControl(),
      get formState(): never {
        throw new Error('read')
      },
    }
    expect(asForm(form)).toBe(form)
  })

  it('rejects everything else', () => {
    const label = document.createElement('label')
    const throwing = {
      get control(): never {
        throw new Error('read')
      },
    }
    for (const value of [null, undefined, 1, 'a', {}, { control: {} }, label, throwing]) {
      expect(asForm(value)).toBeUndefined()
    }
  })
})

describe('inspectForm', () => {
  it('lists values, errors and flags', () => {
    const control = createControl({
      fields: ['email', 'name'],
      values: { email: 'x', name: '' },
      defaults: { email: '', name: '' },
      state: {
        errors: { email: { type: 'pattern', message: 'Not an email', ref: {} } },
        touchedFields: { email: true },
      },
    })
    expect(rows(control).email).toMatchObject({
      value: '"x"',
      error: { type: 'pattern', message: 'Not an email' },
      dirty: true,
      touched: true,
    })
    expect(rows(control).name).toMatchObject({ error: undefined, dirty: false, touched: false })
  })

  it('reports isValid only when the app reads it', () => {
    const control = createControl({ state: { isValid: true } })
    expect(stateOf(control).isValid).toBeUndefined()
    control._proxyFormState!.isValid = 'all'
    expect(stateOf(control).isValid).toBe(true)
  })

  it('trusts the dirty flags of the app when it reads them', () => {
    const control = createControl({
      fields: ['a'],
      values: { a: 'set' },
      defaults: { a: '' },
    })
    expect(stateOf(control).isDirty).toBe(true)
    control._proxyFormState!.isDirty = 'all'
    control._proxyFormState!.dirtyFields = true
    expect(stateOf(control).isDirty).toBe(false)
    expect(rows(control).a!.dirty).toBe(false)
  })

  it('does not call a field without a default dirty until it is edited', () => {
    const control = createControl({ fields: ['a'], values: { a: '' } })
    expect(rows(control).a!.dirty).toBe(false)
    control._formState.dirtyFields = { a: true }
    expect(rows(control).a!.dirty).toBe(true)
  })

  it('puts a field array before its items and shows its root error', () => {
    const control = createControl({
      fields: ['title', 'items.0.sku'],
      arrays: ['items'],
      values: { title: '', items: [{ sku: 'a' }] },
      state: { errors: { items: Object.assign([], { root: { type: 'minLength', message: '' } }) } },
    })
    expect(Object.keys(rows(control))).toEqual(['title', 'items', 'items.0.sku'])
    expect(rows(control).items).toMatchObject({
      kind: 'array',
      value: '1 item',
      error: { type: 'minLength' },
    })
  })

  it('drops the fields of removed array items', () => {
    const control = createControl({
      fields: ['items.0.sku', 'items.1.sku'],
      arrays: ['items'],
      values: { items: [{ sku: 'a' }] },
    })
    expect(fieldNames(control)).toEqual(['items', 'items.0.sku'])
  })

  it('lists errors that belong to no field', () => {
    const control = createControl({
      fields: ['a'],
      values: { a: '' },
      state: { errors: { root: { server: { type: 'server', message: 'Down' } } } },
    })
    expect(rows(control)['root.server']).toMatchObject({
      kind: 'error',
      error: { type: 'server', message: 'Down' },
    })
  })

  it('marks fields whose input is gone', () => {
    const control = createControl({ fields: ['a'], values: { a: '' } })
    ;(control._fields.a as { _f: { mount: boolean } })._f.mount = false
    expect(rows(control).a!.unmounted).toBe(true)
  })
})

describe('listErrors', () => {
  it('finds nested errors, also of a field called type', () => {
    expect(listErrors({ address: { type: { type: 'required', message: 'Pick' } } })).toEqual([
      ['address.type', { type: 'required', message: 'Pick' }],
    ])
  })

  it('does not follow the elements in errors', () => {
    const ref = document.createElement('input')
    expect(listErrors({ a: { ref }, b: { type: 'required', ref } })).toEqual([
      ['b', { type: 'required', message: '' }],
    ])
  })
})

describe('labels and elements', () => {
  it('names a form by component and id, even with an input named id', () => {
    const form = document.createElement('form')
    form.id = 'login'
    const input = document.createElement('input')
    input.name = 'id'
    form.append(input)
    document.body.append(form)
    const control = createControl({ fields: ['id'], refs: { id: input } })
    expect(fieldElement(control, 'id')).toBe(input)
    expect(formLabel(control, 'LoginForm')).toBe('LoginForm #login')
    expect(formLabel(control, 't')).toBe('#login')
    form.remove()
    expect(fieldElement(control, 'id')).toBeUndefined()
  })

  it('falls back to the field names', () => {
    expect(formLabel(createControl({ fields: ['a', 'b'] }), 't')).toBe('a, b')
    expect(formLabel(createControl(), '')).toBe('Form')
  })
})

describe('values', () => {
  it('previews values on one line', () => {
    expect(preview(undefined)).toBe('undefined')
    expect(preview(NaN)).toBe('NaN')
    expect(preview('a\nb')).toBe('"a\\nb"')
    expect(preview({ a: [1] })).toBe('{"a":[1]}')
    expect(preview('x'.repeat(500)).length).toBe(120)
    expect(preview(new File([], 'cv.pdf'))).toBe('File cv.pdf')
  })

  it('copies circular values', () => {
    const value: Record<string, unknown> = { a: 1 }
    value.self = value
    expect(toPlain(value)).toEqual({ a: 1, self: '[Circular]' })
  })

  it('compares by structure', () => {
    expect(sameValue({ a: [new Date(0)] }, { a: [new Date(0)] })).toBe(true)
    expect(sameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(sameValue([], {})).toBe(false)
    expect(sameValue(NaN, NaN)).toBe(true)
  })
})
