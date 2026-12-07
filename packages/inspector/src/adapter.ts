/**
 * One group of values in the details of a component, such as its props or state.
 */
export interface InspectorSection {
  /** Heading, such as `Props`. */
  title: string
  /**
   * What to show. A plain object is listed key by key; anything else is shown as one value.
   */
  value: unknown
  /**
   * Writes one top-level key. When present, string, number and boolean values of the
   * section become editable in place.
   *
   * @param key - Key of {@link InspectorSection.value} being changed.
   * @param value - New value, already converted to the type of the old one.
   */
  edit?(key: string, value: unknown): void
}

/**
 * Teaches the component inspector about one framework. The inspector draws the tree,
 * the details, highlighting and tap-to-pick; the adapter only answers questions about the
 * framework's own objects, so it can stay small.
 *
 * Every method is called again on each refresh (once a second while the panel is visible,
 * and whenever {@link InspectorAdapter.subscribe} fires), so answers should be cheap and
 * read live data.
 *
 * @typeParam N - The framework's node, such as a Vue component instance.
 *
 * @example
 * ```ts
 * const adapter: InspectorAdapter<Widget> = {
 *   framework: 'Widgets',
 *   roots: () => window.widgets.roots,
 *   children: (widget) => widget.children,
 *   name: (widget) => widget.constructor.name,
 *   elements: (widget) => [widget.element],
 *   sections: (widget) => [{ title: 'State', value: widget.state, edit: (key, value) => widget.set(key, value) }],
 * }
 * ```
 */
export interface InspectorAdapter<N extends object = object> {
  /** Framework name, used in messages such as "No Vue apps on this page". */
  framework: string
  /** Top-level nodes, such as mounted apps or roots. */
  roots(): readonly N[]
  /** Child components of a node, in render order. */
  children(node: N): readonly N[]
  /** Display name, such as the component's name. */
  name(node: N): string
  /** The node's `key`, shown next to its name. */
  key?(node: N): string | number | undefined | null
  /** Short labels shown after the name, such as `Suspense` or `memo`. */
  badges?(node: N): readonly string[]
  /**
   * A stable identity for nodes that are recreated on each refresh, such as virtual nodes.
   * Selection and expanded state are kept per identity. Defaults to the node itself.
   */
  identity?(node: N): unknown
  /** The node's DOM elements, used for highlighting and "Show in Elements". */
  elements?(node: N): readonly Element[]
  /** The node rendering `element`, used by tap-to-pick. */
  find?(element: Element): N | undefined
  /** Where the component is defined, such as `src/App.vue:12`. */
  source?(node: N): string | undefined
  /** Groups of values shown in the details pane. */
  sections(node: N): readonly InspectorSection[]
  /**
   * Calls `listener` when the tree may have changed, for frameworks that announce updates.
   *
   * @returns A function that removes the listener.
   */
  subscribe?(listener: () => void): () => void
  /** Text for the empty state when {@link InspectorAdapter.roots} returns nothing. */
  empty?: { title: string; description: string }
}
