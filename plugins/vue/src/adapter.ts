import type { VueHookHandle } from '@hinano/hooks'
import type { InspectorAdapter, InspectorSection } from '@hinano/inspector'

export interface VNode {
  type: unknown
  key?: unknown
  el?: Node | null
  component?: Instance | null
  suspense?: { activeBranch?: VNode | null } | null
  children?: unknown
}

export interface Instance {
  uid: number
  type: {
    name?: string
    __name?: string
    __file?: string
    computed?: Record<string, unknown>
    __isKeepAlive?: boolean
    __isSuspense?: boolean
    __asyncLoader?: unknown
  }
  vnode: VNode
  subTree?: VNode | null
  parent: Instance | null
  appContext?: { app?: App }
  props: Record<string, unknown>
  attrs: Record<string, unknown>
  setupState: Record<string, unknown>
  data: Record<string, unknown>
  proxy?: Record<string, unknown> | null
  isUnmounted?: boolean
}

export interface App {
  _instance?: Instance | null
  _container?: (Element & { _vnode?: VNode }) | null
  config?: { globalProperties?: Record<string, unknown> }
}

interface PiniaStore {
  $id: string
  $state: Record<string, unknown>
  $patch(partial: Record<string, unknown>): void
}

const MAX_SCAN = 5000

function childVNodes(children: unknown): VNode[] {
  return Array.isArray(children)
    ? children.filter((child): child is VNode => typeof child === 'object' && child !== null)
    : []
}

/** Component instances directly under a virtual node, through fragments and suspense. */
export function componentsIn(vnode: VNode | null | undefined, depth = 0): Instance[] {
  if (!vnode || depth > 200) return []
  if (vnode.component) return [vnode.component]
  if (vnode.suspense) return componentsIn(vnode.suspense.activeBranch, depth + 1)
  return childVNodes(vnode.children).flatMap((child) => componentsIn(child, depth + 1))
}

/** Top-level DOM elements a component renders. */
export function elementsOf(vnode: VNode | null | undefined, depth = 0): Element[] {
  if (!vnode || depth > 200) return []
  if (vnode.component) return elementsOf(vnode.component.subTree, depth + 1)
  if (vnode.suspense) return elementsOf(vnode.suspense.activeBranch, depth + 1)
  if (vnode.el && vnode.el.nodeType === 1) return [vnode.el as Element]
  return childVNodes(vnode.children).flatMap((child) => elementsOf(child, depth + 1))
}

export function componentName(instance: Instance): string {
  const type = instance.type
  const file = type.__file
    ?.split(/[/\\]/)
    .pop()
    ?.replace(/\.\w+$/, '')
  return type.name || type.__name || file || (instance.parent ? 'Anonymous' : 'App')
}

// Production builds without devtools support never call the hook, but mount() always
// leaves the root vnode on the container.
function scanRoots(doc: Document): Instance[] {
  const found: Instance[] = []
  const all = doc.body?.getElementsByTagName('*') ?? []
  for (let i = 0; i < all.length && i < MAX_SCAN; i++) {
    const container = all[i] as Element & { _vnode?: VNode; __vue_app__?: App }
    const instance = container.__vue_app__?._instance ?? container._vnode?.component
    if (instance && !found.includes(instance)) found.push(instance)
  }
  return found
}

function ownKeys(
  record: Record<string, unknown> | undefined,
  skip: (key: string, value: unknown) => boolean,
) {
  const result: Record<string, unknown> = {}
  if (!record) return result
  for (const key of Object.keys(record)) {
    let value: unknown
    try {
      value = record[key]
    } catch {
      continue
    }
    if (!skip(key, value)) result[key] = value
  }
  return result
}

const isComponentLike = (value: unknown) =>
  typeof value === 'function' ||
  (typeof value === 'object' &&
    value !== null &&
    ('render' in value || 'setup' in value || '__name' in value || 'template' in value))

function appSections(app: App | undefined): InspectorSection[] {
  const globals = app?.config?.globalProperties
  if (!globals) return []
  const sections: InspectorSection[] = []

  const pinia = globals.$pinia as { _s?: Map<string, PiniaStore> } | undefined
  pinia?._s?.forEach((store, id) => {
    sections.push({
      title: `Pinia · ${id}`,
      value: store.$state,
      edit: (key, value) => store.$patch({ [key]: value }),
    })
  })

  const router = globals.$router as
    | { currentRoute?: { value?: Record<string, unknown> } }
    | undefined
  const route = router?.currentRoute?.value
  if (route) {
    const { path, name, params, query, hash, fullPath, meta } = route
    sections.push({ title: 'Route', value: { path, name, params, query, hash, fullPath, meta } })
  }
  return sections
}

/** Inspector adapter for Vue 3, reading component instances through the `vue` early hook. */
export function vueAdapter(
  hook: VueHookHandle | undefined,
  doc: Document = document,
): InspectorAdapter<Instance> {
  return {
    framework: 'Vue',
    roots() {
      const roots = ((hook?.apps ?? []) as App[]).flatMap((app) =>
        app._instance ? [app._instance] : [],
      )
      return roots.length ? roots : scanRoots(doc)
    },
    children: (instance) => componentsIn(instance.subTree),
    name: componentName,
    key(instance) {
      const key = instance.vnode.key
      return typeof key === 'string' || typeof key === 'number' ? key : undefined
    },
    badges(instance) {
      const type = instance.type
      const badges: string[] = []
      if (type.__isKeepAlive) badges.push('KeepAlive')
      if (type.__isSuspense) badges.push('Suspense')
      if (type.__asyncLoader) badges.push('async')
      if (!instance.parent) badges.push('app')
      return badges
    },
    elements: (instance) => elementsOf(instance.subTree),
    find: (element) =>
      (element as Element & { __vueParentComponent?: Instance }).__vueParentComponent,
    source: (instance) => instance.type.__file,
    sections(instance) {
      const sections: InspectorSection[] = [{ title: 'Props', value: instance.props }]

      const setup = ownKeys(
        instance.setupState,
        (key, value) => key.startsWith('__') || isComponentLike(value),
      )
      if (Object.keys(setup).length) {
        sections.push({
          title: 'Setup',
          value: setup,
          edit: (key, value) => {
            instance.setupState[key] = value
          },
        })
      }

      if (instance.data && Object.keys(instance.data).length) {
        sections.push({
          title: 'Data',
          value: instance.data,
          edit: (key, value) => {
            instance.data[key] = value
          },
        })
      }

      const computed = Object.keys(instance.type.computed ?? {})
      if (computed.length && instance.proxy) {
        sections.push({
          title: 'Computed',
          value: Object.fromEntries(computed.map((key) => [key, instance.proxy![key]])),
        })
      }

      if (Object.keys(instance.attrs ?? {}).length)
        sections.push({ title: 'Attrs', value: instance.attrs })
      if (!instance.parent) sections.push(...appSections(instance.appContext?.app))
      return sections
    },
    subscribe: hook ? (listener) => hook.subscribe(listener) : undefined,
    empty: {
      title: 'No Vue apps on this page',
      description:
        'Vue 3 apps show up here once mounted. hinano has to load before Vue for development details; production builds are found by scanning the page.',
    },
  }
}
