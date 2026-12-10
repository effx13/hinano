import type { ReactHookHandle } from '@hinano/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormMethods } from '../src/form'
import type { Fiber } from '../src/react'
import { createFormTracker } from '../src/tracker'
import { createControl } from './control'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

function component(name: string, ...refs: unknown[]): Fiber {
  let hook: object | null = null
  for (const current of refs.reverse()) hook = { memoizedState: { current }, next: hook }
  return { tag: 0, type: { name }, memoizedState: hook, memoizedProps: {} }
}

function tree(...children: Fiber[]): Fiber {
  children.forEach((child, index) => (child.sibling = children[index + 1] ?? null))
  return { tag: 3, child: children[0] ?? null }
}

function setup(root: Fiber | undefined, forms?: Array<[string, FormMethods]>) {
  const fiberRoot = { current: root }
  const original = vi.fn<() => void>()
  const stub = {
    onCommitFiberRoot: original as (...args: unknown[]) => void,
    renderers: new Map([[1, {}]]),
    getFiberRoots: () => new Set(root ? [fiberRoot] : []),
  }
  const onChange = vi.fn<() => void>()
  const tracker = createFormTracker({
    win: window as Window & typeof globalThis,
    hook: { stub, detected: () => true } as unknown as ReactHookHandle,
    forms,
    onChange,
  })
  return { tracker, stub, original, onChange, fiberRoot }
}

const labels = (tracker: ReturnType<typeof setup>['tracker']) =>
  tracker.list().map((form) => form.label)

describe('createFormTracker', () => {
  it('finds useForm refs anywhere in a component', () => {
    const form = { control: createControl({ fields: ['a'] }) }
    const { tracker } = setup(tree(component('Other', 1), component('LoginForm', null, form)))
    tracker.start()
    expect(labels(tracker)).toEqual(['LoginForm'])
    expect(tracker.list()[0]!.methods).toBe(form)
    tracker.dispose()
  })

  it('lists a form once and numbers forms with the same label', () => {
    const first = { control: createControl() }
    const second = { control: createControl() }
    const child = component('Field')
    child.memoizedProps = { control: first.control }
    const { tracker } = setup(
      tree(component('Form1', first), component('Form1', second), component('Form1', first), child),
    )
    tracker.start()
    expect(labels(tracker)).toEqual(['Form1', 'Form1 (2)'])
    tracker.dispose()
  })

  it('prefers the label passed by the app', () => {
    const form = { control: createControl() }
    const { tracker } = setup(tree(component('Login', form)), [['checkout', form]])
    tracker.start()
    expect(labels(tracker)).toEqual(['checkout'])
    tracker.dispose()
  })

  it('finds a control passed as a prop', () => {
    const control = createControl({ fields: ['a', 'b'] })
    const field = component('Field')
    field.memoizedProps = { control }
    const { tracker } = setup(tree(field))
    tracker.start()
    expect(labels(tracker)).toEqual(['a, b'])
    tracker.dispose()
  })

  it('finds React trees through the page when no hook saw them', () => {
    const form = { control: createControl() }
    const container = document.createElement('div')
    const root: Fiber & { stateNode?: unknown } = tree(component('Late', form))
    root.stateNode = { current: root }
    Object.assign(container, { __reactContainer$abc: root })
    document.body.append(container)
    const { tracker, fiberRoot } = setup(undefined)
    fiberRoot.current = undefined
    tracker.start()
    expect(tracker.hasReact()).toBe(true)
    expect(labels(tracker)).toEqual(['Late'])

    root.child = null
    vi.advanceTimersByTime(2000)
    expect(labels(tracker)).toEqual([])
    tracker.dispose()
  })

  it('follows commits while started and lets go of unmounted forms', () => {
    const control = createControl()
    const { tracker, stub, original, fiberRoot, onChange } = setup(
      tree(component('LoginForm', { control })),
    )
    tracker.start()
    expect(control.observers.size).toBe(1)

    fiberRoot.current = tree()
    stub.onCommitFiberRoot(1, fiberRoot)
    stub.onCommitFiberRoot(1, fiberRoot)
    expect(original).toHaveBeenCalledTimes(2)
    expect(tracker.list()).toHaveLength(1)
    onChange.mockClear()
    vi.advanceTimersByTime(450)
    expect(tracker.list()).toHaveLength(0)
    expect(control.observers.size).toBe(0)
    expect(onChange).toHaveBeenCalledTimes(1)
    tracker.dispose()
  })

  it('throttles form updates', () => {
    const control = createControl()
    const { tracker, onChange } = setup(tree(component('LoginForm', { control })))
    tracker.start()
    onChange.mockClear()
    for (const observer of control.observers) {
      observer.next()
      observer.next()
    }
    expect(onChange).not.toHaveBeenCalled()
    vi.advanceTimersByTime(150)
    expect(onChange).toHaveBeenCalledTimes(1)
    tracker.dispose()
  })

  it('keeps ids across stop and start, and restores everything', () => {
    const control = createControl()
    const { tracker, stub, original, onChange, fiberRoot } = setup(
      tree(component('LoginForm', { control })),
    )
    tracker.start()
    const { id } = tracker.list()[0]!
    tracker.stop()
    expect(control.observers.size).toBe(0)
    onChange.mockClear()
    stub.onCommitFiberRoot(1, fiberRoot)
    vi.advanceTimersByTime(5000)
    expect(onChange).not.toHaveBeenCalled()

    tracker.start()
    expect(tracker.list()[0]!.id).toBe(id)
    tracker.dispose()
    expect(stub.onCommitFiberRoot).toBe(original)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('finds the element behind a Controller', () => {
    const control = createControl({ fields: ['color'] })
    const element = document.createElement('div')
    const controller = component('Controller')
    controller.memoizedProps = { name: 'color', control }
    controller.child = { tag: 5, type: 'div', stateNode: element, memoizedProps: {} }
    const { tracker } = setup(tree(component('LoginForm', { control }), controller))
    tracker.start()
    const form = tracker.list()[0]!
    expect(tracker.elementOf(form, 'color')).toBe(element)
    expect(tracker.elementOf(form, 'size')).toBeUndefined()
    tracker.dispose()
  })
})
