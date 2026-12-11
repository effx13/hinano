import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hideSecrets, recordEvents } from '../src/record'
import type { Step } from '../src/types'

let steps: Step[] = []
let stop: () => void

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const types = () => steps.map((step) => step.type)

const input = (selector: string, value: string, type = 'input') => {
  const field = $<HTMLInputElement>(selector)
  field.value = value
  field.dispatchEvent(new Event(type, { bubbles: true, composed: true }))
}
const key = (type: string, name: string, init: KeyboardEventInit = {}) =>
  document.body.dispatchEvent(
    new KeyboardEvent(type, { key: name, bubbles: true, composed: true, ...init }),
  )

beforeEach(() => {
  steps = []
  document.body.innerHTML = `<form><label for="name">Name</label><input id="name">
    <input id="pw" type="password"><input id="otp" autocomplete="one-time-code">
    <input id="card" autocomplete="section-a cc-number"><input id="check" type="checkbox">
    <select id="pick"><option value="a">A</option><option value="b">B</option></select></form>
    <button id="go"><span>Go</span></button><hinano-devtools></hinano-devtools>`
  stop = recordEvents(window, { steps: () => [...steps], set: (next) => (steps = next) }, false)
})

afterEach(() => {
  stop()
  document.body.innerHTML = ''
})

describe('recordEvents', () => {
  it('records a click on the control, not on what is inside it', () => {
    $('#go span').click()
    expect(steps).toHaveLength(1)
    expect(steps[0]!.selectors![0]).toEqual(['aria/Go[role="button"]'])
  })

  it('keeps the selectors an element had when it was pressed', () => {
    const button = $('#go')
    button.addEventListener('pointerdown', () => (button.textContent = 'Busy'), { once: true })
    $('#go span').dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    button.click()
    expect(steps[0]!.selectors![0]).toEqual(['aria/Go[role="button"]'])
  })

  it('finds the control around an icon in a shadow root', () => {
    const icon = document.createElement('x-icon')
    icon.attachShadow({ mode: 'open' }).innerHTML = '<svg></svg>'
    $('#go').append(icon)
    icon
      .shadowRoot!.querySelector('svg')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(steps[0]!.selectors).toContainEqual(['#go'])
  })

  it('masks fields by name, and ones that showed dots when focused', () => {
    document.body.insertAdjacentHTML('beforeend', '<input name="userPassword"><input id="x">')
    input('[name=userPassword]', 'hunter2')
    const field = $<HTMLInputElement>('#x')
    field.type = 'password'
    field.dispatchEvent(new Event('focusin', { bubbles: true, composed: true }))
    field.type = 'text'
    input('#x', 'hunter2')
    expect(steps.map((step) => step.masked)).toEqual([true, true])
    expect(JSON.stringify(steps)).not.toContain('hunter2')
  })

  it('hides secrets in URLs', () => {
    expect(hideSecrets('https://a.test/?user=me&password=x%20y&q=1#cvv=2')).toBe(
      'https://a.test/?user=me&password=***&q=1#cvv=***',
    )
    expect(hideSecrets('https://a.test/?k=1&compass=n&option=2', new Set(['k']))).toBe(
      'https://a.test/?k=***&compass=n&option=2',
    )
  })

  it('records typing as one step per field', () => {
    input('#name', 'a')
    input('#name', 'ab')
    input('#name', 'ab', 'change')
    expect(steps).toHaveLength(1)
    expect(steps[0]).toMatchObject({ type: 'change', value: 'ab' })
  })

  it('does not repeat a value the change event reports late', () => {
    input('#name', 'ab')
    key('keydown', 'Tab')
    input('#name', 'ab', 'change')
    key('keyup', 'Tab')
    expect(types()).toEqual(['change', 'keyDown', 'keyUp'])
  })

  it('never records secrets', () => {
    for (const field of ['#pw', '#otp', '#card']) {
      input(field, 'hunter2')
      input(field, 'hunter2', 'change')
    }
    expect(steps).toHaveLength(3)
    expect(steps.every((step) => step.masked && step.value === '')).toBe(true)
    expect(JSON.stringify(steps)).not.toContain('hunter2')
  })

  it('keeps hiding a password that is shown as text', () => {
    input('#pw', 'hunt')
    $<HTMLInputElement>('#pw').type = 'text'
    input('#pw', 'hunter2')
    expect(JSON.stringify(steps)).not.toContain('hunt')
  })

  it('records a select as a change and a checkbox as a click', () => {
    input('#pick', 'b', 'change')
    $('#check').click()
    expect(types()).toEqual(['change', 'click'])
    expect(steps[0]).toMatchObject({ value: 'b', control: 'select' })
  })

  it('records only keys that matter', () => {
    for (const name of ['a', ' ', 'Backspace']) key('keydown', name)
    key('keydown', 'Enter', { ctrlKey: true })
    key('keydown', 'Enter', { isComposing: true })
    key('keyup', 'Escape')
    expect(steps).toEqual([])
    key('keydown', 'Tab', { shiftKey: true })
    key('keyup', 'Tab')
    key('keyup', 'Shift')
    expect(steps.map((step) => `${step.type} ${step.key}`)).toEqual([
      'keyDown Shift',
      'keyDown Tab',
      'keyUp Tab',
      'keyUp Shift',
    ])
  })

  it('ignores hinano', () => {
    const inner = document.createElement('button')
    const root = $('hinano-devtools').attachShadow({ mode: 'open' })
    root.append(inner)
    inner.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    $('hinano-devtools').click()
    expect(steps).toEqual([])
  })

  it('ignores events from scripts and stops', () => {
    stop()
    stop = recordEvents(window, { steps: () => [...steps], set: (next) => (steps = next) })
    $('#go').click()
    expect(steps).toEqual([])
    stop()
    stop = () => {}
    $('#go').click()
    expect(steps).toEqual([])
  })

  it('leaves out scrolling nobody asked for', () => {
    document.dispatchEvent(new Event('scroll'))
    expect(steps).toEqual([])
    document.body.dispatchEvent(new Event('wheel', { bubbles: true }))
    document.dispatchEvent(new Event('scroll'))
    document.dispatchEvent(new Event('scroll'))
    expect(types()).toEqual(['scroll'])
  })
})
