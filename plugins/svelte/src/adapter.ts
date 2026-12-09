import type { SvelteHookHandle, SvelteLegacyComponent } from '@hinano/hooks'
import type { InspectorAdapter, InspectorSection } from '@hinano/inspector'

const MAX_SCAN = 20_000

/** A Svelte 5 component context, which the development build puts on every element. */
export interface ComponentContext {
  p: ComponentContext | null
  s: Record<string, unknown> | null
  function?: ((...args: unknown[]) => unknown) & { name: string }
}

type Meta = {
  component?: ComponentContext | null
  loc?: { file: string; line: number; column: number }
}
type Tagged = Element & { __svelte_meta?: Meta | null }

/** A node of the Svelte tree: a Svelte 5 component context or a Svelte 4 component. */
export type SvelteNode = ComponentContext | SvelteLegacyComponent

interface Snapshot {
  roots: ComponentContext[]
  children: Map<ComponentContext, ComponentContext[]>
  elements: Map<ComponentContext, Element[]>
}

// mount() and some blocks push contexts without a component; they are skipped.
function owner(context: ComponentContext | null | undefined): ComponentContext | null {
  let current = context ?? null
  while (current && !current.function) current = current.p
  return current
}

export function scan(doc: Document): Snapshot {
  const children = new Map<ComponentContext, ComponentContext[]>()
  const elements = new Map<ComponentContext, Element[]>()
  const roots: ComponentContext[] = []
  const seen = new Set<ComponentContext>()

  const add = (context: ComponentContext) => {
    let current: ComponentContext | null = owner(context)
    while (current && !seen.has(current)) {
      seen.add(current)
      const parent: ComponentContext | null = owner(current.p)
      if (parent) {
        const list = children.get(parent)
        if (list) list.push(current)
        else children.set(parent, [current])
      } else {
        roots.push(current)
      }
      current = parent
    }
  }

  const all = doc.body?.getElementsByTagName('*') ?? []
  for (let i = 0; i < all.length && i < MAX_SCAN; i++) {
    const element = all[i] as Tagged
    const context = owner(element.__svelte_meta?.component ?? null)
    if (!context) continue
    add(context)
    const parent = owner((element.parentElement as Tagged | null)?.__svelte_meta?.component ?? null)
    if (parent !== context) {
      const list = elements.get(context)
      if (list) list.push(element)
      else elements.set(context, [element])
    }
  }
  return { roots, children, elements }
}

function filenameOf(fn: unknown): string | undefined {
  if (typeof fn !== 'function') return undefined
  const symbol = Object.getOwnPropertySymbols(fn).find((item) => item.description === 'filename')
  const file = symbol ? (fn as unknown as Record<symbol, unknown>)[symbol] : undefined
  return typeof file === 'string' ? file : undefined
}

const isLegacy = (node: SvelteNode): node is SvelteLegacyComponent => '$$' in node

export function componentName(node: SvelteNode): string {
  if (isLegacy(node)) return node.constructor.name || 'Component'
  const file = filenameOf(node.function)
    ?.split(/[/\\]/)
    .pop()
    ?.replace(/\.svelte$/, '')
  return file || node.function?.name || 'Component'
}

function legacySections(component: SvelteLegacyComponent): InspectorSection[] {
  const sections: InspectorSection[] = []
  const props = component.$$?.props ?? {}
  const ctx = component.$$?.ctx ?? []
  const values = Object.fromEntries(
    Object.entries(props).map(([name, index]) => [name, ctx[index]]),
  )
  if (Object.keys(values).length) sections.push({ title: 'Props', value: values })
  const state = component.$capture_state?.()
  if (state && Object.keys(state).length) {
    sections.push({
      title: 'State',
      value: state,
      edit: component.$inject_state
        ? (key, value) => component.$inject_state!({ [key]: value })
        : undefined,
    })
  }
  return sections
}

/**
 * Inspector adapter for Svelte. Svelte 5 development builds tag each element with its
 * component context, and contexts link to their parent, so the tree is rebuilt from the
 * page on each refresh. Svelte 3 and 4 components come from the `svelte` early hook.
 */
export function svelteAdapter(
  hook: SvelteHookHandle | undefined,
  doc: Document = document,
): InspectorAdapter<SvelteNode> {
  let snapshot: Snapshot = { roots: [], children: new Map(), elements: new Map() }

  return {
    framework: 'Svelte',
    roots() {
      snapshot = scan(doc)
      return [...snapshot.roots, ...(hook?.legacy() ?? [])]
    },
    children: (node) => (isLegacy(node) ? [] : (snapshot.children.get(node) ?? [])),
    name: componentName,
    badges: (node) => (isLegacy(node) ? ['Svelte 4'] : []),
    elements: (node) => (isLegacy(node) ? [] : (snapshot.elements.get(node) ?? [])),
    find(element) {
      return owner((element as Tagged).__svelte_meta?.component) ?? undefined
    },
    source: (node) => (isLegacy(node) ? undefined : filenameOf(node.function)),
    sections(node) {
      if (isLegacy(node)) return legacySections(node)
      const props = node.s ?? {}
      const value: Record<string, unknown> = {}
      for (const key of Object.keys(props)) {
        if (key.startsWith('$$')) continue
        try {
          value[key] = props[key]
        } catch {}
      }
      return [{ title: 'Props', value }]
    },
    empty: {
      title: 'No Svelte components found',
      description:
        'Svelte 5 components show up in development builds, which tag the page with their components. Production builds keep no component information.',
    },
  }
}
