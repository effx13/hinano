import { describe, expect, it } from 'vitest'
import { errorTexts, fieldNames, formLabel, preview, valueAt } from '../src/format'
import type { FormEntry } from '../src/tracker'

describe('errorTexts', () => {
  it.each([
    ['Required', ['Required']],
    [undefined, []],
    [new Error('boom'), ['boom']],
    [
      [{ message: 'Too short', path: ['a'] }, 'Bad'],
      ['Too short', 'Bad'],
    ],
    [{ email: [{ message: 'Invalid' }], age: 'Too low' }, ['email: Invalid', 'age: Too low']],
    [42, ['42']],
    [true, ['true']],
    [{ code: 3 }, ['{"code":3}']],
  ])('%j', (error, expected) => {
    expect(errorTexts(error)).toEqual(expected)
  })
})

describe('valueAt', () => {
  const values = { people: [{ name: 'Ada' }, null], a: { b: 0 } }
  it.each([
    ['people[0].name', 'Ada'],
    ['people[1].name', undefined],
    ['people[7].name', undefined],
    ['a.b', 0],
  ])('%s', (name, expected) => {
    expect(valueAt(values, name)).toBe(expected)
  })
})

it('previews values JSON cannot hold', () => {
  const circular: Record<string, unknown> = {}
  circular.self = circular
  expect(preview(circular)).toBe('[object Object]')
  expect(preview(BigInt(10))).toBe('10n')
  expect(preview(new File([], 'cv.pdf'))).toBe('File cv.pdf')
})

it('lists registered fields only', () => {
  expect(fieldNames({ fieldMeta: { a: {}, b: undefined } })).toEqual(['a'])
  expect(fieldNames({})).toEqual([])
})

describe('formLabel', () => {
  const form = (id: string, mounted = true): FormEntry => ({
    id,
    number: 2,
    mounted,
    state: { values: { email: '', password: '' } },
    options: undefined,
    submissions: [],
  })
  it.each([':r1:', '_r_0_', '«r3»', 'b1946ac9-2492-d234-7c62-35c6b1946ac9'])(
    'numbers generated id %s',
    (id) => {
      expect(formLabel(form(id))).toBe('Form 2 (email, password)')
    },
  )
  it('keeps ids the app chose', () => {
    expect(formLabel(form('register'))).toBe('register')
    expect(formLabel(form('signup', false))).toBe('signup (unmounted)')
  })
})
