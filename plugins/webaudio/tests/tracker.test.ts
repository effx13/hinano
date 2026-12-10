import { describe, expect, it, vi } from 'vitest'
import { createAudioTracker, MAX_CONTEXTS, MAX_NODES } from '../src/tracker'
import type { AudioWindow } from '../src/tracker'

function fakeWindow() {
  class Param {
    value = 0
    setValueAtTime() {}
  }
  class Node extends EventTarget {
    calls: unknown[][] = []
    constructor(public context: any) {
      super()
    }
    connect(...args: unknown[]) {
      this.calls.push(['connect', ...args])
      return args[0] instanceof Node ? args[0] : undefined
    }
    disconnect(...args: unknown[]) {
      this.calls.push(['disconnect', ...args])
    }
  }
  class Gain extends Node {
    gain = new Param()
  }
  class AudioScheduledSourceNode extends Node {
    start() {}
  }
  class Base extends EventTarget {
    state = 'suspended'
    destination: Node
    constructor(public options?: unknown) {
      super()
      this.destination = new Node(this)
    }
    createGain() {
      return new Gain(this)
    }
    createAnalyser() {
      return new Node(this)
    }
    createOscillator() {
      return new AudioScheduledSourceNode(this)
    }
    createBuffer() {
      return {}
    }
  }
  class AudioContext extends Base {
    static hint = 'static'
    async resume() {
      this.state = 'running'
    }
    async suspend() {
      this.state = 'suspended'
    }
  }
  class OfflineAudioContext extends Base {
    async startRendering() {}
    async suspend() {}
  }
  return {
    AudioNode: Node,
    AudioParam: Param,
    WeakRef,
    BaseAudioContext: Base,
    AudioContext,
    webkitAudioContext: AudioContext,
    OfflineAudioContext,
    AudioScheduledSourceNode,
    Gain,
  }
}

declare const WeakRef: new <T>(value: T) => { deref(): T | undefined }

const track = (win: ReturnType<typeof fakeWindow>) =>
  createAudioTracker(win as unknown as AudioWindow)

const shape = (graph: ReturnType<ReturnType<typeof track>['graph']>) =>
  graph.links.map((link) => `${link.from}>${link.to}${link.param ? `.${link.param}` : ''}`)

describe('createAudioTracker', () => {
  it('stays out of the way without Web Audio or WeakRef', () => {
    const tracker = createAudioTracker({})
    expect(tracker.supported).toBe(false)
    expect(tracker.contexts()).toEqual([])
    tracker.dispose()
  })

  it('keeps constructors looking and behaving like the originals', () => {
    const win = fakeWindow()
    const Native = win.AudioContext
    const tracker = track(win)
    const context = new win.AudioContext({ a: 1 })
    expect(context).toBeInstanceOf(win.AudioContext)
    expect(context).toBeInstanceOf(Native)
    expect(context.options).toEqual({ a: 1 })
    expect(context.constructor).toBe(win.AudioContext)
    expect(win.AudioContext.hint).toBe('static')
    expect(win.AudioContext.name).toBe('AudioContext')
    expect(win.webkitAudioContext).toBe(win.AudioContext)
    class Mine extends win.AudioContext {
      constructor() {
        super()
        this.createGain()
      }
    }
    const mine = new Mine()
    expect(mine).toBeInstanceOf(Mine)
    expect(Object.getPrototypeOf(mine)).toBe(Mine.prototype)
    expect(() => (win.AudioContext as unknown as () => void)()).toThrow(TypeError)
    expect(tracker.contexts().map((item) => item.late)).toEqual([false, false])
    expect(tracker.graph(2).nodes).toHaveLength(2)
    tracker.dispose()
  })

  it('records nodes, connections and parameter modulation', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const context = new win.AudioContext()
    const osc = context.createOscillator()
    const gain = context.createGain()
    const lfo = new win.AudioScheduledSourceNode(context)
    expect(osc.connect(gain)).toBe(gain)
    gain.connect(context.destination)
    gain.connect(context.destination)
    lfo.connect(gain.gain)
    expect(shape(tracker.graph(1))).toEqual(['1>2', '2>0', '3>2.gain'])
    expect(tracker.graph(1).nodes.map((item) => item.source)).toEqual([
      undefined,
      'not started',
      undefined,
      undefined,
    ])
    osc.start()
    expect(tracker.graph(1).nodes[1]!.source).toBe('started')
    osc.dispatchEvent(new Event('ended'))
    expect(tracker.graph(1).nodes.map((item) => item.id)).toEqual([0, 2, 3])
    expect(shape(tracker.graph(1))).toEqual(['2>0', '3>2.gain'])
    tracker.dispose()
  })

  it('follows every form of disconnect', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const context = new win.AudioContext()
    const [a, b, c] = [context.createGain(), context.createGain(), context.createGain()]
    const all = () => {
      a.connect(b)
      a.connect(c, 1)
      a.connect(c, 0, 2)
      a.connect(b.gain)
    }
    const after = (...args: unknown[]) => {
      all()
      a.disconnect(...args)
      const result = shape(tracker.graph(1))
      a.disconnect()
      return result
    }
    expect(after()).toEqual([])
    expect(after(0)).toEqual(['1>3'])
    expect(after(c)).toEqual(['1>2', '1>2.gain'])
    expect(after(c, 1)).toEqual(['1>2', '1>3', '1>2.gain'])
    expect(after(c, 0, 2)).toEqual(['1>2', '1>3', '1>2.gain'])
    expect(after(c, 0, 1)).toEqual(['1>2', '1>3', '1>3', '1>2.gain'])
    expect(after(b.gain)).toEqual(['1>2', '1>3', '1>3'])
    tracker.dispose()
  })

  it('does not record a call that throws', () => {
    const win = fakeWindow()
    win.AudioNode.prototype.connect = () => {
      throw new Error('no')
    }
    const tracker = track(win)
    const context = new win.AudioContext()
    expect(() => context.createGain().connect(context.destination)).toThrow('no')
    expect(tracker.graph(1).links).toEqual([])
    tracker.dispose()
  })

  it('finds a context made earlier when it is used again', () => {
    const win = fakeWindow()
    const context = new win.AudioContext()
    const tracker = track(win)
    expect(tracker.contexts()).toEqual([])
    context.createGain()
    expect(tracker.contexts()[0]).toMatchObject({ id: 1, late: true, context })
    tracker.dispose()
  })

  it('knows who suspended a context', async () => {
    const win = fakeWindow()
    const tracker = track(win)
    const context = new win.AudioContext()
    const by = () => tracker.contexts()[0]!.suspendedBy
    expect(by()).toBeUndefined()
    await context.suspend()
    expect(by()).toBe('page')
    await tracker.resume(1)
    expect([by(), context.state]).toEqual([undefined, 'running'])
    await tracker.suspend(1)
    expect([by(), context.state]).toEqual(['devtools', 'suspended'])
    await context.resume()
    expect(by()).toBeUndefined()
    tracker.dispose()
  })

  it('taps the destination without showing the tap, and lets go of it', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const context = new win.AudioContext()
    const gain = context.createGain()
    gain.connect(context.destination)
    gain.calls.length = 0
    const tap = tracker.tap(1)!
    expect(gain.calls).toEqual([['connect', tap.analyser, 0]])
    expect(tracker.graph(1).nodes).toHaveLength(2)
    expect(tap.sources()).toBe(1)

    const late = context.createGain()
    late.connect(context.destination)
    expect(tap.sources()).toBe(2)
    expect(late.calls[1]).toEqual(['connect', tap.analyser, 0])

    late.disconnect(context.destination)
    expect(late.calls[3]).toEqual(['disconnect', tap.analyser, 0])
    expect(tap.sources()).toBe(1)

    tap.dispose()
    expect(gain.calls[1]).toEqual(['disconnect', tap.analyser, 0])
    expect(gain.calls).toHaveLength(2)
    tracker.dispose()
  })

  it('does not tap offline or closed contexts', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const offline = new win.OfflineAudioContext()
    expect(offline.state).toBe('suspended')
    const closed = new win.AudioContext()
    closed.state = 'closed'
    expect(tracker.contexts().map((item) => item.offline)).toEqual([true, false])
    expect(tracker.tap(1)).toBeUndefined()
    expect(tracker.tap(2)).toBeUndefined()
    tracker.dispose()
  })

  it('caps nodes and contexts', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const context = new win.AudioContext()
    const keep = Array.from({ length: MAX_NODES + 9 }, () => context.createGain())
    expect(tracker.graph(1).nodes).toHaveLength(MAX_NODES)
    expect(tracker.graph(1).dropped).toBe(keep.length + 1 - MAX_NODES)
    const { dropped } = tracker.graph(1)
    keep[keep.length - 1]!.connect(keep[keep.length - 2]!)
    expect(tracker.graph(1).dropped).toBe(dropped)
    const more = Array.from({ length: MAX_CONTEXTS }, () => new win.AudioContext())
    expect(tracker.contexts()).toHaveLength(more.length)
    tracker.dispose()
  })

  it('restores everything on dispose', () => {
    const win = fakeWindow()
    const snapshot = () => [
      ...Object.values(win),
      ...[
        win.BaseAudioContext,
        win.AudioContext,
        win.OfflineAudioContext,
        win.AudioNode,
        win.AudioScheduledSourceNode,
      ].flatMap((item) => Object.values(Object.getOwnPropertyDescriptors(item.prototype))),
    ]
    const before = snapshot()
    const tracker = track(win)
    expect(snapshot()).not.toEqual(before)
    tracker.dispose()
    expect(snapshot()).toEqual(before)
  })

  it('leaves later patches alone and stops recording', () => {
    const win = fakeWindow()
    const tracker = track(win)
    const ours = win.AudioNode.prototype.connect
    const theirs = vi.fn<(...args: unknown[]) => unknown>(function (
      this: unknown,
      ...args: unknown[]
    ) {
      return Reflect.apply(ours, this, args)
    })
    win.AudioNode.prototype.connect = theirs as never
    const Sub = class extends win.AudioContext {}
    win.AudioContext = Sub as never
    tracker.dispose()
    expect(win.AudioNode.prototype.connect).toBe(theirs)
    expect(win.AudioContext).toBe(Sub)
    const context = new Sub()
    const gain = context.createGain()
    expect(gain.connect(context.destination)).toBe(context.destination)
    expect(tracker.contexts()).toEqual([])
  })
})
