import type { Component } from 'solid-js'
import { createComponent } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import { render } from 'solid-js/web'

export interface MountedComponent<P> {
  /** Replaces the component's props. Unchanged values keep their DOM. */
  update(props: P): void
  dispose(): void
}

/**
 * Renders a `@noah/ui` component into an element from plain JavaScript, for
 * plugins that are not written in Solid.
 *
 * @example
 * const tree = mountComponent(JsonTree, container, { value: state })
 * tree.update({ value: nextState })
 */
export function mountComponent<P extends object>(
  component: Component<P>,
  container: HTMLElement,
  props: P,
): MountedComponent<P> {
  const [state, setState] = createStore<P>({ ...props })
  const dispose = render(() => createComponent(component, state), container)

  return {
    update(next) {
      setState(reconcile({ ...next }))
    },
    dispose,
  }
}
