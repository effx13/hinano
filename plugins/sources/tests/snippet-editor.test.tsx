import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { ConsoleAPICalledEvent } from '@hinano/protocol'
import { createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SnippetEditor } from '../src/snippet-view'

let agent: Agent | undefined
let dispose: (() => void) | undefined

afterEach(() => {
  dispose?.()
  agent?.dispose()
  document.body.replaceChildren()
})

function setup(code: string) {
  agent = createAgent()
  const [client, server] = createMemoryTransportPair()
  agent.connect(server)
  const session = createSession(client)
  const logged: ConsoleAPICalledEvent[] = []
  session.on('Runtime.consoleAPICalled', (event) => logged.push(event))
  void session.send('Runtime.enable', {})
  const onSave = vi.fn<(code: string) => void>()
  const onRename = vi.fn<(name: string) => void>()
  const onDelete = vi.fn<() => void>()
  const onFlush = vi.fn<() => void>()
  const [snippet, setSnippet] = createSignal({ id: 'a', name: 'Snippet', code })
  dispose = render(
    () => (
      <SnippetEditor
        session={session}
        snippet={snippet()}
        onSave={onSave}
        onRename={onRename}
        onDelete={onDelete}
        onFlush={onFlush}
      />
    ),
    document.body,
  )
  return { logged, onSave, onRename, onDelete, onFlush, setSnippet }
}

const labelled = <T extends HTMLElement = HTMLButtonElement>(label: string) =>
  document.querySelector<T>(`[aria-label="${label}"]`)!
const buttonNamed = (text: string) =>
  [...document.querySelectorAll('button')].find((button) => button.textContent === text)!
const key = (target: Element, name: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
const microtask = () => Promise.resolve()

const status = () => document.querySelector('[role="status"]')!

describe('snippet editor', () => {
  it('runs the code, shows the result and logs it to the console', async () => {
    const { logged } = setup('const a = 40\na + 2')
    document.querySelector<HTMLButtonElement>('[aria-label="Run"]')!.click()
    await vi.waitFor(() => expect(status().textContent).toBe('42'))
    await vi.waitFor(() => expect(logged[logged.length - 1]?.args[0]?.value).toBe(42))
    expect(logged[logged.length - 1]?.type).toBe('log')
  })

  it('shows and logs errors', async () => {
    const { logged } = setup('missingName')
    document
      .querySelector('textarea')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }))
    await vi.waitFor(() => expect(status().textContent).toMatch(/^Uncaught ReferenceError/))
    expect(status().classList.contains('v-error')).toBe(true)
    await vi.waitFor(() => expect(logged[logged.length - 1]?.type).toBe('error'))
  })

  it('benchmarks the code', async () => {
    setup('Math.sqrt(2)')
    const select = document.querySelector('select')!
    select.value = '100'
    select.dispatchEvent(new Event('change'))
    document.querySelector<HTMLButtonElement>('.button')!.click()
    await vi.waitFor(() => expect(status().textContent).toMatch(/ops\/sec, mean .* \(100 runs\)$/))
  })

  it('saves the code as it is typed', () => {
    const { onSave } = setup('')
    const area = document.querySelector('textarea')!
    area.value = '1'
    area.dispatchEvent(new Event('input'))
    expect(onSave).toHaveBeenCalledWith('1')
  })

  it('flushes pending code when the editor loses focus and when it closes', () => {
    const { onFlush } = setup('')
    document.querySelector('textarea')!.dispatchEvent(new Event('blur'))
    expect(onFlush).toHaveBeenCalledTimes(1)
    dispose?.()
    dispose = undefined
    expect(onFlush).toHaveBeenCalledTimes(2)
  })

  it('shows code that another tab saved', () => {
    const { setSnippet, onSave } = setup('old')
    setSnippet({ id: 'a', name: 'Snippet', code: 'new' })
    expect(document.querySelector('textarea')!.value).toBe('new')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('renames in place with Enter and cancels with Escape', async () => {
    const ask = vi.fn<typeof prompt>()
    vi.stubGlobal('prompt', ask)
    const { onRename } = setup('')

    labelled('Rename snippet').click()
    await microtask()
    let input = labelled<HTMLInputElement>('Snippet name')
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('Snippet')
    expect(document.querySelector('h2')).toBeNull()
    input.value = 'timer'
    key(input, 'Enter')
    expect(onRename).toHaveBeenCalledExactlyOnceWith('timer')
    expect(document.querySelector('[aria-label="Snippet name"]')).toBeNull()
    expect(document.activeElement).toBe(labelled('Rename snippet'))

    labelled('Rename snippet').click()
    await microtask()
    input = labelled<HTMLInputElement>('Snippet name')
    input.value = 'dropped'
    key(input, 'Escape')
    expect(onRename).toHaveBeenCalledTimes(1)
    expect(document.querySelector('h2')!.textContent).toBe('Snippet')

    labelled('Rename snippet').click()
    await microtask()
    input = labelled<HTMLInputElement>('Snippet name')
    input.value = '  '
    input.dispatchEvent(new Event('blur'))
    expect(onRename).toHaveBeenCalledTimes(1)
    labelled('Rename snippet').click()
    await microtask()
    input = labelled<HTMLInputElement>('Snippet name')
    input.value = 'on blur'
    input.dispatchEvent(new Event('blur'))
    expect(onRename).toHaveBeenLastCalledWith('on blur')
    expect(ask).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('asks in the panel before deleting', async () => {
    const ask = vi.fn<typeof confirm>(() => true)
    vi.stubGlobal('confirm', ask)
    const { onDelete } = setup('')
    const trash = labelled('Delete snippet')

    trash.click()
    await microtask()
    const group = document.querySelector('[role="group"]')!
    expect(group.textContent).toContain('Delete Snippet?')
    expect(group.getAttribute('aria-labelledby')).toBe(group.querySelector('span')!.id)
    expect(trash.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(buttonNamed('Cancel'))
    expect(onDelete).not.toHaveBeenCalled()

    key(buttonNamed('Cancel'), 'Escape')
    expect(document.querySelector('[role="group"]')).toBeNull()
    expect(document.activeElement).toBe(trash)

    trash.click()
    buttonNamed('Cancel').click()
    expect(document.querySelector('[role="group"]')).toBeNull()
    expect(onDelete).not.toHaveBeenCalled()

    trash.click()
    buttonNamed('Delete').click()
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(ask).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
