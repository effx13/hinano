import type { Component } from 'solid-js'
import { createComponent } from 'solid-js'
import { createStore, reconcile } from 'solid-js/store'
import { render } from 'solid-js/web'

/** Handle returned by {@link mountComponent}. */
export interface MountedComponent<P> {
  /**
   * Replaces all of the component's props with `props`. The new props are
   * diffed against the old ones, so only the parts that changed re-render and
   * the rest keep their DOM and internal state (such as which tree nodes are
   * open). Props left out of `props` become `undefined`, so always pass the
   * full set.
   *
   * @param props - The complete new props.
   */
  update(props: P): void
  /**
   * Unmounts the component: runs its cleanups and removes what it rendered
   * from the container. Call it from your plugin's `render` cleanup. The
   * handle must not be used afterwards.
   */
  dispose(): void
}

/**
 * Renders a `@hinano/ui` component into an element from plain JavaScript, for
 * plugins that are not written in Solid. Plugins written in Solid should use
 * the components in JSX instead.
 *
 * Props are copied into a Solid store, so the component reacts to
 * {@link MountedComponent.update} like it would to changing signals.
 *
 * @param component - Any component from `@hinano/ui`, such as `JsonTree` or
 * `DataGrid`.
 * @param container - Element to render into, usually the `container` your
 * plugin's `render` receives. Pass an empty element, as Solid's `render`
 * expects.
 * @param props - Initial props. The object is shallow-copied, so mutating it
 * later has no effect; use `update` instead.
 * @returns A handle to update the props and to unmount the component.
 *
 * @remarks
 * Components that read Solid context cannot get it this way. In particular
 * `ObjectTree`, and `Value` given an object or function, from
 * `@hinano/ui/remote-object` need a `SessionContext` provider and throw without
 * one, so they are only usable from Solid. Plain objects and arrays in props are wrapped in store proxies,
 * so compare them by content rather than identity inside custom renderers.
 *
 * @example
 * import { mountComponent } from '@hinano/ui/mount'
 * import { JsonTree } from '@hinano/ui/json-tree'
 *
 * render(container) {
 *   const tree = mountComponent(JsonTree, container, { value: store.getState(), expandDepth: 1 })
 *   const unsubscribe = store.subscribe(() =>
 *     tree.update({ value: store.getState(), expandDepth: 1 }),
 *   )
 *   return () => {
 *     unsubscribe()
 *     tree.dispose()
 *   }
 * }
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
