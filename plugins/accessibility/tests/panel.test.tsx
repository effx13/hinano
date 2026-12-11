import type { PluginContext } from '@hinano/plugin-kit'
import { render } from 'solid-js/web'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { objects } from '../src/page'
import { AccessibilityPanel } from '../src/panel'
import type { Audit } from '../src/results'

const cleanups: Array<() => void> = []

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  document.body.replaceChildren()
})

const nodes = (count: number, element?: Element) =>
  Array.from({ length: count }, (_, index) => ({
    element,
    selector: `#n${index}`,
    html: '<p>',
    summary: 'Fix any of the following:\n  This',
  }))

const audit = (count: number, element?: Element): Audit => ({
  violations: [
    {
      id: 'image-alt',
      impact: 'critical',
      help: 'Images need alt',
      description: 'Why',
      helpUrl: 'https://dequeuniversity.com/rules',
      tags: ['wcag2a', 'wcag111'],
      nodes: nodes(count, element),
    },
    {
      id: 'region',
      impact: 'moderate',
      help: 'Use landmarks',
      description: '',
      helpUrl: '',
      tags: ['best-practice'],
      nodes: nodes(1, element),
    },
  ],
  incomplete: [],
  passed: 2,
  tabStops: element ? [{ element, role: 'button', name: '' }] : [],
})

function mount(scan: () => Promise<Audit>) {
  const setBadge = vi.fn<(value?: string | number) => void>()
  const execute = vi.fn<(id: string, objectId: string) => Promise<void>>(async () => {})
  const context = {
    session: { send: async () => ({ nodeId: 1 }) },
    storage: { get: (_key: string, fallback: unknown) => fallback, set: () => {} },
    ui: { onVisibilityChange: () => () => {}, setBadge },
    commands: { has: () => true, execute },
  } as unknown as PluginContext
  const store = { register: () => 'object-1', release: () => {} }
  const domain = objects({ store } as unknown as Parameters<typeof objects>[0])
  const container = document.createElement('div')
  document.body.append(container)
  const dispose = render(() => <AccessibilityPanel context={context} scan={scan} />, container)
  cleanups.push(dispose, () => domain.dispose?.())
  const button = (text: string) =>
    Array.from(container.querySelectorAll('button')).find((item) =>
      item.textContent.includes(text),
    )!
  return { container, setBadge, execute, button }
}

describe('AccessibilityPanel', () => {
  it('scans when opened, sets the badge and follows the best practices toggle', async () => {
    const { container, setBadge } = mount(async () => audit(2))
    await vi.waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(3))
    container.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    expect(setBadge).toHaveBeenLastCalledWith(2)
    expect(container.textContent).not.toContain('Use landmarks')
  })

  it('shows long lists in steps', async () => {
    const { container, button } = mount(async () => audit(60))
    await vi.waitFor(() => button('Images need alt').click())
    expect(container.querySelectorAll('.a11y-node')).toHaveLength(25)
    button('Show 25 of 35 more').click()
    button('Show 10 of 10 more').click()
    expect(container.querySelectorAll('.a11y-node')).toHaveLength(60)
    expect(container.querySelector('.a11y-more')).toBeNull()
  })

  it('reveals an element, and says when it is gone', async () => {
    const element = document.createElement('img')
    document.body.append(element)
    const { container, button, execute } = mount(async () => audit(1, element))
    await vi.waitFor(() => button('Images need alt').click())
    button('Reveal').click()
    await vi.waitFor(() =>
      expect(execute).toHaveBeenCalledWith('elements.revealObject', 'object-1'),
    )
    element.remove()
    button('#n0').click()
    expect(container.querySelector('[role=status]')!.textContent).toBe(
      'The element is no longer in the page',
    )
    expect(container.querySelector('.a11y-node')!.textContent).toContain('No longer in the page')
  })

  it('reports a failed scan and can try again', async () => {
    const scan = vi
      .fn<() => Promise<Audit>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ violations: [], incomplete: [], passed: 12, tabStops: [] })
    const { container, button } = mount(scan)
    await vi.waitFor(() => expect(container.textContent).toContain('boom'))
    button('Try again').click()
    await vi.waitFor(() => expect(container.textContent).toContain('No issues found'))
    expect(container.textContent).toContain('12 rules passed')
  })

  it('lists tab stops and points out the ones without a name', async () => {
    const element = document.createElement('button')
    const { container, button } = mount(async () => audit(1, element))
    await vi.waitFor(() => expect(container.textContent).toContain('Images need alt'))
    button('Outline').click()
    expect(container.querySelector('.a11y-scroll ol')!.textContent).toBe(
      '1 buttonNo accessible name',
    )
  })

  it('ignores a scan that ends after the panel is gone', async () => {
    let finish!: (audit: Audit) => void
    const { setBadge } = mount(() => new Promise((resolve) => (finish = resolve)))
    await vi.waitFor(() => expect(finish).toBeDefined())
    cleanups.splice(0).forEach((cleanup) => cleanup())
    finish(audit(2))
    await Promise.resolve()
    expect(setBadge).toHaveBeenLastCalledWith()
  })
})
