import { createAgent } from '@hinano/agent'
import type { Agent } from '@hinano/agent'
import { createMemoryTransportPair, createSession } from '@hinano/protocol'
import type { ConsoleAPICalledEvent } from '@hinano/protocol'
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
  dispose = render(
    () => (
      <SnippetEditor
        session={session}
        snippet={{ id: 'a', name: 'Snippet', code }}
        onSave={onSave}
        onRename={() => {}}
        onDelete={() => {}}
      />
    ),
    document.body,
  )
  return { logged, onSave }
}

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
})
