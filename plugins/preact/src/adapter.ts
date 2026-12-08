import type { PreactHookHandle } from '@hinano/hooks'
import type { InspectorAdapter, InspectorSection } from '@hinano/inspector'

// Preact 10 and 11 mangle internals to the same names: `__k` children, `__e` DOM,
// `__c` component, `__v` vnode, `__H` hooks.
export interface VNode {
  type: unknown
  props: Record<string, unknown>
  key?: unknown
  __k?: Array<VNode | null> | null
  __e?: Node | null
  __c?: Component | null
}

interface HookState {
  __?: unknown
  __N?: unknown[]
  __H?: unknown
  t?: unknown
  u?: unknown
  c?: { __c?: string; __?: unknown; displayName?: string }
}

export interface Component {
  props: Record<string, unknown>
  state?: Record<string, unknown>
  context?: Record<string, { props?: { value?: unknown } }>
  __v?: VNode | null
  __H?: { __: HookState[] }
  setState(update: Record<string, unknown>): void
  constructor: unknown
}

type Container = Element & { __k?: VNode | null }

const MAX_SCAN = 5000

function isComponent(vnode: VNode, fragment: unknown): boolean {
  return typeof vnode.type === 'function' && vnode.type !== fragment && !!vnode.__c
}

/** Component instances directly under a vnode, looking through elements and fragments. */
export function componentsIn(
  vnode: VNode | null | undefined,
  fragment: unknown,
  depth = 0,
): Component[] {
  if (!vnode || depth > 500) return []
  return (vnode.__k ?? []).flatMap((child) => {
    if (!child) return []
    return isComponent(child, fragment) ? [child.__c!] : componentsIn(child, fragment, depth + 1)
  })
}

/** Top-level DOM elements a vnode renders. */
export function elementsOf(vnode: VNode | null | undefined, depth = 0): Element[] {
  if (!vnode || depth > 500) return []
  if (typeof vnode.type === 'string') return vnode.__e?.nodeType === 1 ? [vnode.__e as Element] : []
  return (vnode.__k ?? []).flatMap((child) => elementsOf(child, depth + 1))
}

export function componentName(component: Component): string {
  const type = component.__v?.type as { displayName?: string; name?: string } | undefined
  return type?.displayName || type?.name || 'Anonymous'
}

function scanContainers(doc: Document): Container[] {
  const found: Container[] = []
  const check = (element: Container) => {
    const root = element.__k
    if (root && typeof root === 'object' && 'type' in root && 'props' in root) found.push(element)
  }
  check(doc.documentElement as Container)
  const all = doc.body?.getElementsByTagName('*') ?? []
  for (let i = 0; i < all.length && i < MAX_SCAN; i++) check(all[i] as Container)
  return found
}

/** Values of a function component's hooks, named by what they look like. */
export function hookSections(component: Component): InspectorSection[] {
  const list = component.__H?.__ ?? []
  const state: Record<string, unknown> = {}
  const setters: Record<string, (value: unknown) => void> = {}
  const memos: Record<string, unknown> = {}
  const contexts: Record<string, unknown> = {}

  list.forEach((hook, index) => {
    const name = `#${index}`
    if (typeof hook.t === 'function' && Array.isArray(hook.__)) {
      const pair = (hook.__N ?? hook.__) as [unknown, (value: unknown) => void]
      state[name] = pair[0]
      // Swapping the reducer for a moment sets the value directly, for useReducer too.
      if (typeof pair[1] === 'function') {
        setters[name] = (value) => {
          const reducer = hook.t
          hook.t = () => value
          try {
            pair[1](value)
          } finally {
            hook.t = reducer
          }
        }
      }
    } else if (hook.c) {
      const provider = hook.c.__c ? component.context?.[hook.c.__c] : undefined
      contexts[hook.c.displayName || name] = provider ? provider.props?.value : hook.c.__
    } else if ('__H' in hook) {
      memos[name] = hook.__
    }
  })

  const sections: InspectorSection[] = []
  if (Object.keys(state).length) {
    sections.push({
      title: 'State hooks',
      value: state,
      edit: (key, value) => setters[key]?.(value),
    })
  }
  if (Object.keys(memos).length) sections.push({ title: 'Memos and refs', value: memos })
  if (Object.keys(contexts).length) sections.push({ title: 'Context', value: contexts })
  return sections
}

/**
 * Inspector adapter for Preact 10 and 11. Roots come from the `preact` early hook when the
 * app imports `preact/debug` or `preact/devtools`, and otherwise from scanning the page for
 * containers Preact rendered into.
 */
export function preactAdapter(
  hook: PreactHookHandle | undefined,
  doc: Document = document,
): InspectorAdapter<Component> {
  const fragmentOf = (container: Container) => hook?.renderers[0]?.Fragment ?? container.__k?.type

  let fragment: unknown

  return {
    framework: 'Preact',
    roots() {
      const known = (hook?.containers ?? []).filter((item) => item.isConnected) as Container[]
      const containers = known.length ? known : scanContainers(doc)
      return containers.flatMap((container) => {
        fragment = fragmentOf(container)
        return componentsIn(container.__k, fragment)
      })
    },
    children: (component) => componentsIn(component.__v, fragment),
    name: componentName,
    key(component) {
      const key = component.__v?.key
      return typeof key === 'string' || typeof key === 'number' ? key : undefined
    },
    badges(component) {
      const type = component.__v?.type as { prototype?: { render?: unknown } } | undefined
      return type?.prototype?.render ? ['class'] : []
    },
    elements: (component) => elementsOf(component.__v),
    sections(component) {
      const sections: InspectorSection[] = [{ title: 'Props', value: component.props }]
      const type = component.__v?.type as { prototype?: { render?: unknown } } | undefined
      if (type?.prototype?.render && component.state) {
        sections.push({
          title: 'State',
          value: component.state,
          edit: (key, value) => component.setState({ [key]: value }),
        })
      }
      return sections.concat(hookSections(component))
    },
    subscribe: hook ? (listener) => hook.subscribe(listener) : undefined,
    empty: {
      title: 'No Preact roots on this page',
      description:
        'Preact apps show up here once rendered. Import "preact/debug" in development for live updates.',
    },
  }
}
