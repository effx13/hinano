import { disguise } from '@hinano/agent'

/** Nodes remembered per context. Nodes created past this are counted, not listed. */
export const MAX_NODES = 500

/** Contexts remembered at once; the oldest one is dropped first. */
export const MAX_CONTEXTS = 32

const MAX_EDGES = 64

interface Ref<T> {
  deref(): T | undefined
}

/** The globals the tracker reads from the page's window. */
export interface AudioWindow {
  AudioNode?: typeof AudioNode
  AudioParam?: typeof AudioParam
  WeakRef?: new <T extends object>(value: T) => Ref<T>
}

/** Whether a source node was started, when that is known. */
export type SourceState = 'not started' | 'started' | 'ended'

/** Who called `suspend()` on a context last, if `resume()` was not called since. */
export type Suspender = 'page' | 'devtools'

/** A context the tracker has seen and that is still alive. */
export interface ContextInfo {
  /** Number shown next to the name, counted from 1. */
  id: number
  /** The page's context, held weakly. */
  readonly context: BaseAudioContext | undefined
  /** The context renders to a buffer instead of the speakers. */
  offline: boolean
  /** The context existed before the tracker could see it, so earlier nodes may be missing. */
  late: boolean
  /** Who suspended it, when that was a call to `suspend()`. */
  suspendedBy: Suspender | undefined
}

/** A live node of a context. */
export interface NodeInfo {
  /** Number within its context. The destination always has `0`. */
  id: number
  /** Class name without the `Node` suffix, such as `Gain` or `BiquadFilter`. */
  kind: string
  /** The page's node, held weakly. */
  readonly node: AudioNode | undefined
  /** For source nodes, whether `start()` was called. `undefined` when not known. */
  source: SourceState | undefined
}

/** A connection between two live nodes, or from a node to an `AudioParam` of another. */
export interface Link {
  /** Id of the node the signal comes from. */
  from: number
  /** Id of the node the signal goes to. */
  to: number
  /** Name of the parameter being modulated, or `undefined` for a connection to an input. */
  param?: string
  /** Output index on `from`. */
  output: number
  /** Input index on `to`. */
  input: number
}

/** The audio graph of one context at one moment. */
export interface Graph {
  /** Live nodes, the destination first. */
  nodes: NodeInfo[]
  /** Connections between them. */
  links: Link[]
  /** Nodes that were not recorded because the context already had {@link MAX_NODES}. */
  dropped: number
}

/** A level tap made by {@link AudioTracker.tap}. */
export interface Tap {
  /** Receives everything that reaches the destination. Its output is not connected. */
  analyser: AnalyserNode
  /** How many connections to the destination are being measured. */
  sources(): number
  /** Disconnects the analyser from the page's nodes. */
  dispose(): void
}

/** Follows the page's Web Audio use. Made by {@link createAudioTracker}. */
export interface AudioTracker {
  /** `false` when the browser has no Web Audio or no `WeakRef`; nothing is patched then. */
  supported: boolean
  /** Lists the contexts seen so far that are still alive. */
  contexts(): ContextInfo[]
  /** Reads the current graph of a context. */
  graph(id: number): Graph
  /** Resumes a context. Rejects when the browser refuses. */
  resume(id: number): Promise<void>
  /** Suspends a context. */
  suspend(id: number): Promise<void>
  /**
   * Connects an `AnalyserNode` beside the nodes that feed the destination. Its output is
   * not connected, so what is heard does not change. A context has one tap at a time.
   */
  tap(id: number): Tap | undefined
  /** Stops recording and restores the page. */
  dispose(): void
}

interface Edge {
  target: Ref<AudioNode | AudioParam>
  output: number
  input: number
  tapped: boolean
}

interface NodeRecord {
  id: number
  ref: Ref<AudioNode>
  edges: Edge[]
  source: SourceState | undefined
}

interface ContextRecord {
  id: number
  ref: Ref<BaseAudioContext>
  offline: boolean
  late: boolean
  suspendedBy: Suspender | undefined
  nodes: Map<number, NodeRecord>
  nextNode: number
  dropped: number
  analyser: AnalyserNode | undefined
}

type Method = (this: unknown, ...args: unknown[]) => unknown

const CONTEXTS = [
  'BaseAudioContext',
  'AudioContext',
  'webkitAudioContext',
  'OfflineAudioContext',
  'webkitOfflineAudioContext',
]

const SOURCES = [
  'AudioScheduledSourceNode',
  'AudioBufferSourceNode',
  'OscillatorNode',
  'ConstantSourceNode',
]

const CONTEXT_METHOD = /^(create|resume$|suspend$|close$|decodeAudioData$|startRendering$)/

const PARAMS = [
  'gain',
  'frequency',
  'detune',
  'Q',
  'delayTime',
  'pan',
  'playbackRate',
  'offset',
  'threshold',
  'knee',
  'ratio',
  'attack',
  'release',
  'positionX',
  'positionY',
  'positionZ',
  'orientationX',
  'orientationY',
  'orientationZ',
]

/**
 * The class name of a node without its `Node` suffix, such as `Gain` or `BiquadFilter`.
 * Subclasses made by the page show the built-in class they extend.
 *
 * @param node - Any audio node.
 */
export function kindOf(node: AudioNode): string {
  const tag = (node as unknown as Record<symbol, string | undefined>)[Symbol.toStringTag]
  return (tag ?? node.constructor.name).replace(/Node$/, '')
}

/**
 * Lists a node's audio parameters, including the ones an `AudioWorkletNode` declares.
 *
 * @param node - Any audio node.
 * @returns Name and parameter pairs, in a fixed order.
 */
export function paramsOf(node: AudioNode): Array<[string, AudioParam]> {
  const found: Array<[string, AudioParam]> = []
  for (const name of PARAMS) {
    const value = (node as unknown as Record<string, AudioParam | undefined>)[name]
    if (value && typeof value === 'object' && 'setValueAtTime' in value) found.push([name, value])
  }
  ;(node as Partial<AudioWorkletNode>).parameters?.forEach((param, name) =>
    found.push([name, param]),
  )
  return found
}

// Kept out of the tracker's closures, whose scope would hold the nodes strongly.
function contextInfo({ id, ref, offline, late, suspendedBy }: ContextRecord): ContextInfo {
  return {
    id,
    offline,
    late,
    suspendedBy,
    get context() {
      return ref.deref()
    },
  }
}

function nodeInfo({ id, ref, source }: NodeRecord, kind: string): NodeInfo {
  return {
    id,
    kind,
    source,
    get node() {
      return ref.deref()
    },
  }
}

/**
 * Starts following every audio context and node of a page.
 *
 * Context constructors are wrapped in a `Proxy`, and `connect`, `disconnect`, `start` and
 * the context methods are wrapped on their prototypes. Contexts and nodes are held with
 * `WeakRef`, so tracking does not keep them alive.
 *
 * @param win - The page's window.
 * @returns A tracker. Call `dispose` to restore the page.
 *
 * @remarks
 * On `dispose`, a wrapper another script has wrapped in turn is left in place and only
 * stops recording.
 *
 * @example
 * const tracker = createAudioTracker(window)
 * new AudioContext()
 * tracker.contexts().length // 1
 */
export function createAudioTracker(win: AudioWindow): AudioTracker {
  const globals = win as Record<string, unknown>
  const { AudioNode: Node, AudioParam: Param, WeakRef: Weak } = win
  const restores: Array<() => void> = []
  const contexts = new Map<number, ContextRecord>()
  const contextOf = new WeakMap<object, ContextRecord>()
  const nodeOf = new WeakMap<object, NodeRecord>()
  const unlisted = new WeakSet<object>()
  const originals: { resume?: Method; suspend?: Method } = {}
  const { connect, disconnect } = (Node?.prototype ?? {}) as unknown as Record<string, Method>
  const supported = !!(Node && Param && Weak)
  let nextContext = 1
  let active = true

  const pruneContexts = () => {
    for (const [id, record] of contexts) if (!record.ref.deref()) contexts.delete(id)
  }

  const pruneNodes = (record: ContextRecord) => {
    for (const [id, item] of record.nodes) if (!item.ref.deref()) record.nodes.delete(id)
  }

  const seeContext = (context: BaseAudioContext, late: boolean): ContextRecord => {
    const known = contextOf.get(context)
    if (known) return known
    if (contexts.size >= MAX_CONTEXTS) pruneContexts()
    if (contexts.size >= MAX_CONTEXTS) contexts.delete(contexts.keys().next().value as number)
    const record: ContextRecord = {
      id: nextContext++,
      ref: new Weak!(context),
      offline: 'startRendering' in context,
      late,
      suspendedBy: undefined,
      nodes: new Map(),
      nextNode: 1,
      dropped: 0,
      analyser: undefined,
    }
    contextOf.set(context, record)
    contexts.set(record.id, record)
    seeNode(context.destination, false)
    return record
  }

  const seeNode = (node: AudioNode, created: boolean): NodeRecord | undefined => {
    const owner = seeContext(node.context, true)
    const known = nodeOf.get(node)
    if (known) return known
    if (owner.nodes.size >= MAX_NODES) {
      const counted = unlisted.has(node)
      if (!counted && owner.dropped % 50 === 0) pruneNodes(owner)
      if (owner.nodes.size >= MAX_NODES) {
        if (!counted) owner.dropped++
        unlisted.add(node)
        return undefined
      }
    }
    const startable = typeof (node as Partial<OscillatorNode>).start === 'function'
    const record: NodeRecord = {
      id: node === node.context.destination ? 0 : owner.nextNode++,
      ref: new Weak!(node),
      edges: [],
      source: created && startable ? 'not started' : undefined,
    }
    nodeOf.set(node, record)
    owner.nodes.set(record.id, record)
    return record
  }

  const patch = (
    owner: object | undefined,
    name: string,
    after: (self: object, args: unknown[], result: unknown) => void,
  ) => {
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, name)
    if (typeof descriptor?.value !== 'function' || !descriptor.configurable) return
    const original = descriptor.value as Method
    const { wrapper } = {
      wrapper(this: unknown, ...args: unknown[]) {
        const result = Reflect.apply(original, this, args)
        if (active) {
          try {
            after(this as object, args, result)
          } catch {}
        }
        return result
      },
    }
    replace(owner!, name, disguise(wrapper, original))
  }

  const replace = (owner: object, name: string, value: unknown) => {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name)
    if (!descriptor?.configurable || !('value' in descriptor)) return
    Object.defineProperty(owner, name, { ...descriptor, value })
    restores.push(() => {
      if (Object.getOwnPropertyDescriptor(owner, name)?.value === value) {
        Object.defineProperty(owner, name, descriptor)
      }
    })
  }

  const syncTap = (record: ContextRecord): number => {
    const context = record.ref.deref()
    const { analyser } = record
    if (!context || !analyser) return 0
    let count = 0
    for (const item of record.nodes.values()) {
      const node = item.ref.deref()
      if (!node) continue
      for (const edge of item.edges) {
        if (edge.target.deref() !== context.destination) continue
        if (!edge.tapped) {
          try {
            Reflect.apply(connect!, node, [analyser, edge.output])
            edge.tapped = true
          } catch {}
        }
        if (edge.tapped) count++
      }
    }
    return count
  }

  const untap = (analyser: AnalyserNode, node: AudioNode | undefined, edge: Edge) => {
    if (!edge.tapped) return
    edge.tapped = false
    try {
      if (node) Reflect.apply(disconnect!, node, [analyser, edge.output])
    } catch {}
  }

  const stopTap = (record: ContextRecord) => {
    const { analyser } = record
    if (!analyser) return
    for (const item of record.nodes.values()) {
      for (const edge of item.edges) untap(analyser, item.ref.deref(), edge)
    }
    record.analyser = undefined
  }

  const onConnect = (self: object, [target, output, input]: unknown[]) => {
    const isParam = target instanceof Param!
    if (!isParam && !(target instanceof Node!)) return
    const source = seeNode(self as AudioNode, false)
    if (!isParam) seeNode(target, false)
    if (!source) return
    const edge = { output: Number(output) || 0, input: isParam ? 0 : Number(input) || 0 }
    if (source.edges.length >= MAX_EDGES) {
      source.edges = source.edges.filter((item) => item.target.deref())
    }
    const exists = source.edges.some(
      (item) =>
        item.target.deref() === target && item.output === edge.output && item.input === edge.input,
    )
    if (!exists) source.edges.push({ ...edge, target: new Weak!(target), tapped: false })
    const record = contextOf.get((self as AudioNode).context)
    if (record?.analyser) syncTap(record)
  }

  const onDisconnect = (self: object, args: unknown[]) => {
    const node = self as AudioNode
    const source = nodeOf.get(node)
    if (!source) return
    const [first, output, input] = args
    const gone = (edge: Edge) => {
      if (!args.length) return true
      if (typeof first !== 'object' || !first) return edge.output === (Number(first) || 0)
      return (
        edge.target.deref() === first &&
        (output === undefined || edge.output === Number(output)) &&
        (input === undefined || edge.input === Number(input))
      )
    }
    const analyser = contextOf.get(node.context)?.analyser
    source.edges = source.edges.filter((edge) => {
      if (!gone(edge)) return true
      if (analyser) untap(analyser, node, edge)
      return false
    })
  }

  const onStart = (self: object) => {
    const node = self as AudioScheduledSourceNode
    const record = seeNode(node, true)
    const owner = contextOf.get(node.context)
    if (!record || !owner) return
    record.source = 'started'
    const ended = () => {
      record.source = 'ended'
      if (!owner.offline) owner.nodes.delete(record.id)
    }
    node.addEventListener('ended', ended, { once: true })
  }

  const patchContext = (prototype: object, offline: boolean) => {
    for (const method of Object.getOwnPropertyNames(prototype)) {
      if (!CONTEXT_METHOD.test(method)) continue
      if ((method === 'resume' || method === 'suspend') && !offline) {
        originals[method] ??= Object.getOwnPropertyDescriptor(prototype, method)?.value as Method
      }
      patch(prototype, method, (self, _args, result) => {
        const record = seeContext(self as BaseAudioContext, true)
        if (method === 'suspend' && !record.offline) record.suspendedBy = 'page'
        if (method === 'resume') record.suspendedBy = undefined
        if (result instanceof Node!) seeNode(result, true)
      })
    }
  }

  if (supported) {
    const patched = new Set<object>()
    const proxies = new Map<object, object>()
    for (const name of CONTEXTS) {
      const native = globals[name] as (new () => BaseAudioContext) | undefined
      if (typeof native !== 'function') continue
      const { prototype } = native
      if (!patched.has(prototype)) {
        patched.add(prototype)
        patchContext(prototype, name.includes('Offline'))
      }
      if (name === 'BaseAudioContext') continue
      let proxy = proxies.get(native)
      if (!proxy) {
        proxy = new Proxy(native, {
          construct(target, args, newTarget) {
            const context = Reflect.construct(target, args, newTarget) as BaseAudioContext
            if (active) {
              try {
                seeContext(context, false)
              } catch {}
            }
            return context
          },
        })
        proxies.set(native, proxy)
        if (prototype.constructor === native) replace(prototype, 'constructor', proxy)
      }
      replace(globals, name, proxy)
    }
    patch(Node!.prototype, 'connect', onConnect)
    patch(Node!.prototype, 'disconnect', onDisconnect)
    for (const name of SOURCES) {
      patch((globals[name] as { prototype: object } | undefined)?.prototype, 'start', onStart)
    }
  }

  const control = async (id: number, method: 'resume' | 'suspend') => {
    const record = contexts.get(id)
    const context = record?.ref.deref()
    if (!record || !context) return
    if (method === 'resume') record.suspendedBy = undefined
    await Reflect.apply(originals[method]!, context, [])
    if (method === 'suspend') record.suspendedBy = 'devtools'
  }

  return {
    supported,

    contexts() {
      pruneContexts()
      const list: ContextInfo[] = []
      for (const record of contexts.values()) list.push(contextInfo(record))
      return list
    },

    graph(id) {
      const record = contexts.get(id)
      const graph: Graph = { nodes: [], links: [], dropped: record?.dropped ?? 0 }
      if (!record) return graph
      pruneNodes(record)
      const ids = new Map<AudioNode, number>()
      for (const item of record.nodes.values()) {
        const node = item.ref.deref()
        if (!node) continue
        ids.set(node, item.id)
        graph.nodes.push(nodeInfo(item, kindOf(node)))
      }
      let owners: Map<unknown, [number, string]> | undefined
      const ownerOf = (param: AudioParam) => {
        if (!owners) {
          owners = new Map()
          for (const [node, to] of ids) {
            for (const [name, item] of paramsOf(node)) owners.set(item, [to, name])
          }
        }
        return owners.get(param)
      }
      for (const item of record.nodes.values()) {
        item.edges = item.edges.filter((edge) => edge.target.deref())
        for (const { target: ref, output, input } of item.edges) {
          const target = ref.deref()
          const to = ids.get(target as AudioNode)
          if (to !== undefined) {
            graph.links.push({ from: item.id, to, output, input })
          } else if (target instanceof Param!) {
            const owner = ownerOf(target)
            if (owner) {
              graph.links.push({ from: item.id, to: owner[0], param: owner[1], output, input })
            }
          }
        }
      }
      return graph
    },

    resume: (id) => control(id, 'resume'),
    suspend: (id) => control(id, 'suspend'),

    tap(id) {
      const record = contexts.get(id)
      const context = record?.ref.deref()
      if (!record || !context || record.offline || context.state === 'closed') return undefined
      stopTap(record)
      active = false
      let analyser: AnalyserNode
      try {
        analyser = context.createAnalyser()
      } catch {
        return undefined
      } finally {
        active = true
      }
      record.analyser = analyser
      syncTap(record)
      return {
        analyser,
        sources: () => (record.analyser === analyser ? syncTap(record) : 0),
        dispose: () => {
          if (record.analyser === analyser) stopTap(record)
        },
      }
    },

    dispose() {
      for (const record of contexts.values()) stopTap(record)
      active = false
      for (const restore of restores.splice(0).reverse()) restore()
      contexts.clear()
    },
  }
}
