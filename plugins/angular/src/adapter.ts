import type { InspectorAdapter, InspectorSection } from '@hinano/inspector'

const MAX_SCAN = 20_000

/** Angular's development-mode debugging API on `window.ng`. */
export interface AngularDebug {
  getComponent(element: Element): object | null
  getOwningComponent(elementOrDirective: Element | object): object | null
  getHostElement(componentOrDirective: object): Element
  getDirectives(element: Element): object[]
  applyChanges(component: object): void
}

interface ComponentDef {
  selectors?: unknown[][]
  inputs?: Record<string, unknown>
  outputs?: Record<string, unknown>
}

type Constructor = { name?: string; ɵcmp?: ComponentDef }

interface Snapshot {
  roots: object[]
  children: Map<object, object[]>
}

function debugApi(win: Window): AngularDebug | undefined {
  const ng = (win as unknown as { ng?: Partial<AngularDebug> }).ng
  return ng && typeof ng.getComponent === 'function' && typeof ng.getOwningComponent === 'function'
    ? (ng as AngularDebug)
    : undefined
}

function definition(component: object): ComponentDef | undefined {
  return (component.constructor as Constructor).ɵcmp
}

/** Whether a value is an Angular signal, and whether it can be written. */
function signalKind(value: unknown): 'signal' | 'writable' | undefined {
  if (typeof value !== 'function') return undefined
  const marked = Object.getOwnPropertySymbols(value).some(
    (symbol) => symbol.description === 'SIGNAL',
  )
  if (!marked) return undefined
  return typeof (value as { set?: unknown }).set === 'function' ? 'writable' : 'signal'
}

function read(value: unknown): unknown {
  return signalKind(value) ? (value as () => unknown)() : value
}

export function componentName(component: object): string {
  return (component.constructor as Constructor).name || 'Component'
}

export function selectorOf(component: object): string | undefined {
  const first = definition(component)?.selectors?.[0]
  return first?.filter((part) => typeof part === 'string' && part).join('') || undefined
}

function scan(doc: Document, ng: AngularDebug): Snapshot {
  const roots: object[] = []
  const children = new Map<object, object[]>()
  const all = doc.body?.getElementsByTagName('*') ?? []
  for (let i = 0; i < all.length && i < MAX_SCAN; i++) {
    let component: object | null = null
    try {
      component = ng.getComponent(all[i]!)
    } catch {}
    if (!component) continue
    let parent: object | null = null
    try {
      parent = ng.getOwningComponent(all[i]!)
    } catch {}
    if (parent && parent !== component) {
      const list = children.get(parent)
      if (list) list.push(component)
      else children.set(parent, [component])
    } else {
      roots.push(component)
    }
  }
  return { roots, children }
}

function sections(component: object, ng: AngularDebug): InspectorSection[] {
  const record = component as Record<string, unknown>
  const def = definition(component)
  const inputs = Object.keys(def?.inputs ?? {})
  const outputs = new Set(Object.keys(def?.outputs ?? {}))
  const writable = new Set<string>()

  const values = (keys: string[]) => {
    const out: Record<string, unknown> = {}
    for (const key of keys) {
      const value = record[key]
      const kind = signalKind(value)
      if (typeof value === 'function' && !kind) continue
      if (kind !== 'signal') writable.add(key)
      out[key] = read(value)
    }
    return out
  }

  const edit = (key: string, value: unknown) => {
    const current = record[key]
    if (signalKind(current) === 'writable') (current as { set(value: unknown): void }).set(value)
    else record[key] = value
    ng.applyChanges(component)
  }
  const editable = (key: string, value: unknown) => {
    if (!writable.has(key)) throw new Error('This value is read-only')
    edit(key, value)
  }

  const result: InspectorSection[] = []
  const inputValues = values(inputs)
  if (inputs.length) result.push({ title: 'Inputs', value: inputValues, edit: editable })

  const own = Object.keys(record).filter(
    (key) => !inputs.includes(key) && !outputs.has(key) && !key.startsWith('__'),
  )
  const properties = values(own)
  if (Object.keys(properties).length)
    result.push({ title: 'Properties', value: properties, edit: editable })

  if (outputs.size) result.push({ title: 'Outputs', value: [...outputs] })

  try {
    const host = ng.getHostElement(component)
    const directives = ng.getDirectives(host).map((directive) => componentName(directive))
    if (directives.length) result.push({ title: 'Directives', value: directives })
  } catch {}
  return result
}

/**
 * Inspector adapter for Angular, built on the `window.ng` debugging API that Angular
 * provides in development mode. Components are found by scanning the page.
 */
export function angularAdapter(win: Window = window): InspectorAdapter<object> {
  let snapshot: Snapshot = { roots: [], children: new Map() }

  return {
    framework: 'Angular',
    roots() {
      const ng = debugApi(win)
      snapshot = ng ? scan(win.document, ng) : { roots: [], children: new Map() }
      return snapshot.roots
    },
    children: (component) => snapshot.children.get(component) ?? [],
    name: componentName,
    badges(component) {
      const selector = selectorOf(component)
      return selector ? [selector] : []
    },
    elements(component) {
      const element = debugApi(win)?.getHostElement(component)
      return element ? [element] : []
    },
    find(element) {
      const ng = debugApi(win)
      return ng
        ? (ng.getComponent(element) ?? ng.getOwningComponent(element) ?? undefined)
        : undefined
    },
    sections(component) {
      const ng = debugApi(win)
      return ng ? sections(component, ng) : []
    },
    get empty() {
      return {
        title: debugApi(win) ? 'No Angular components found' : 'Angular is not in development mode',
        description:
          'The Angular panel uses the debugging API Angular adds in development mode (window.ng). Production builds (enableProdMode or ng build) do not have it.',
      }
    },
  }
}
