import { describe, expect, it, vi } from 'vitest'
import { threeHook } from '../src/three'
import type { ThreeHookHandle } from '../src/three'

describe('three hook', () => {
  it('stays out of the way of another devtools', () => {
    expect(threeHook.install({ __THREE_DEVTOOLS__: {} } as never)).toBeUndefined()
  })

  it('collects scenes and renderers from three.js', async () => {
    const handle = threeHook.install(globalThis) as ThreeHookHandle
    const listener = vi.fn<() => void>()
    handle.subscribe(listener)

    const THREE = await import('three')
    expect(handle.revision).toBe(THREE.REVISION)
    expect(handle.detected()).toBe(true)

    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()))
    expect(handle.scenes).toEqual([scene])

    const renderer = { render() {} }
    ;(globalThis as any).__THREE_DEVTOOLS__.dispatchEvent(
      new CustomEvent('observe', { detail: renderer }),
    )
    expect(handle.renderers).toEqual([renderer])
    expect(listener).toHaveBeenCalledTimes(3)
  })
})
