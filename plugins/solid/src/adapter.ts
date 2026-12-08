import type { SolidHookHandle, SolidOwner } from '@hinano/hooks'
import type { InspectorAdapter, InspectorSection } from '@hinano/inspector'

const MAX_DEPTH = 1000

type Detached = (owner: SolidOwner) => SolidOwner[]

/**
 * Components owned by `owner`, looking through computations that are not components and
 * through detached roots such as `<For>` items.
 */
export function componentsUnder(owner: SolidOwner, detached?: Detached, depth = 0): SolidOwner[] {
  if (depth > MAX_DEPTH) return []
  const owned = [...(owner.owned ?? []), ...(detached?.(owner) ?? [])]
  return owned.flatMap((child) =>
    child.component ? [child] : componentsUnder(child, detached, depth + 1),
  )
}

function nodesIn(value: unknown, out: Element[], depth = 0): void {
  if (depth > 20 || value == null) return
  if (Array.isArray(value)) value.forEach((item) => nodesIn(item, out, depth + 1))
  else if ((value as Node).nodeType === 1) out.push(value as Element)
}

/** DOM elements a component returned, or those of its child components. */
export function elementsOf(owner: SolidOwner, detached?: Detached, depth = 0): Element[] {
  const out: Element[] = []
  nodesIn(owner.value, out)
  if (out.length || depth > 50) return out
  return componentsUnder(owner, detached).flatMap((child) => elementsOf(child, detached, depth + 1))
}

function isHinanoRoot(root: SolidOwner): boolean {
  return componentsUnder(root).some((component) =>
    elementsOf(component).some((element) => {
      const scope = element.getRootNode() as ShadowRoot
      return !!scope.host && scope.host.localName.startsWith('hinano-')
    }),
  )
}

export function componentName(owner: SolidOwner): string {
  return owner.name || owner.component?.name || (owner.owner ? 'Anonymous' : 'Root')
}

function signalSections(owner: SolidOwner, hook: SolidHookHandle | undefined): InspectorSection[] {
  const signals: Record<string, unknown> = {}
  const writable: Record<string, unknown> = {}
  const stores: Record<string, unknown> = {}
  ;(owner.sourceMap ?? []).forEach((source, index) => {
    const name = source.name || `#${index}`
    if ('observers' in source) {
      signals[name] = source.value
      writable[name] = source
    } else {
      stores[name] = source.value
    }
  })

  const memos: Record<string, unknown> = {}
  ;(owner.owned ?? []).forEach((child, index) => {
    if (!child.component && child.pure && 'observers' in child)
      memos[child.name || `#${index}`] = child.value
  })

  const sections: InspectorSection[] = []
  if (Object.keys(signals).length) {
    sections.push({
      title: 'Signals',
      value: signals,
      edit: hook?.dev ? (key, value) => hook.dev!.writeSignal(writable[key], value) : undefined,
    })
  }
  if (Object.keys(stores).length) sections.push({ title: 'Stores', value: stores })
  if (Object.keys(memos).length) sections.push({ title: 'Memos', value: memos })
  return sections
}

/**
 * Inspector adapter for Solid's development build. Roots come from the `solid` hook, which
 * `@hinano/solid` connects with `<HinanoDevtools />` or `attachSolid()`. Roots of hinano's own
 * window are left out when the app and hinano share one copy of Solid.
 */
export function solidAdapter(hook: SolidHookHandle | undefined): InspectorAdapter<SolidOwner> {
  const hinano = new WeakMap<SolidOwner, boolean>()
  const detached: Detached | undefined = hook ? (owner) => hook.detached(owner) : undefined
  return {
    framework: 'Solid',
    roots() {
      if (!hook) return []
      const roots: SolidOwner[] = []
      for (const root of hook.roots) {
        if (!root.owned?.length) continue
        if (!hinano.get(root) && !isHinanoRoot(root)) roots.push(root)
        else hinano.set(root, true)
      }
      return roots
    },
    children: (owner) => componentsUnder(owner, detached),
    name: componentName,
    badges: (owner) => (owner.owner ? [] : ['root']),
    elements: (owner) => elementsOf(owner, detached),
    sections(owner) {
      const sections: InspectorSection[] = []
      if (owner.props) sections.push({ title: 'Props', value: owner.props })
      return sections.concat(signalSections(owner, hook))
    },
    empty: {
      title: hook?.dev ? 'No Solid roots yet' : 'Solid is not connected',
      description:
        'Solid needs the app to connect its development build: render <HinanoDevtools /> from @hinano/solid, or call attachSolid() from @hinano/solid before render().',
    },
  }
}
